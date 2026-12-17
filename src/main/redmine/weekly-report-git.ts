import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../shared/execution-host/execution-host'
import { mapWithConcurrency } from '../../shared/concurrency/map-with-concurrency'
import {
  issueIdFromBranchName,
  matchCommitsToIssues,
  type WeeklyReportCommit,
  type WeeklyReportGitCommit
} from '../../shared/redmine-weekly-report-commits'
import type { WeeklyReportUnlinkedCommit } from '../../shared/redmine-weekly-report-unlinked'
import { isGitRepoKind } from '../../shared/repository/repo-kind'
import type { Repo } from '../../shared/repository/repo-types'
import {
  getDefaultBaseRefAsync,
  gitExecOptions
} from '../git/refs/resolution/repo-default-base-ref'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'

export type WeeklyReportRepo = Pick<
  Repo,
  'id' | 'path' | 'displayName' | 'kind' | 'connectionId' | 'executionHostId'
>

type GitRange = { since: string; until: string }

const REPO_CONCURRENCY = 3
const BRANCH_CONCURRENCY = 4
const GIT_TIMEOUT_MS = 30_000
// Author date: a rebase rewrites the committer date of every old commit it replays.
const LOG_FORMAT = '--format=%x1e%H%x1f%aI%x1f%s%x1f%B'

/** Only git repos this process can reach; SSH/runtime-host repos are scanned by their own host. */
export function weeklyReportGitRepos(repos: readonly WeeklyReportRepo[]): WeeklyReportRepo[] {
  return repos.filter(
    (repo) => isGitRepoKind(repo) && getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID
  )
}

async function git(repoPath: string, args: string[]): Promise<string> {
  const { stdout } = await gitExecFileAsync(args, {
    ...gitExecOptions(repoPath),
    timeout: GIT_TIMEOUT_MS
  })
  return stdout
}

function parseLog(stdout: string, repo: string): WeeklyReportGitCommit[] {
  return stdout.split('\x1e').flatMap((record) => {
    const [hash, committedOn, subject, message] = record.split('\x1f')
    return hash?.trim() && message !== undefined
      ? [{ hash: hash.trim(), committedOn, subject, message, repo }]
      : []
  })
}

/** Issue id → hash prefixes and branch names written in that issue's description. */
export type WeeklyReportCommitHints = ReadonlyMap<
  number,
  { hashes: readonly string[]; branches: readonly string[] }
>

/** Issues a ref belongs to: the id in its name plus issues whose description names the branch. */
function refIssueIds(name: string, hints: WeeklyReportCommitHints): number[] {
  const ids = new Set<number>()
  const fromName = issueIdFromBranchName(name)
  if (fromName !== null) {
    ids.add(fromName)
  }
  for (const [id, { branches, hashes }] of hints) {
    // Named hashes are exact; the branch may be shared with other issues.
    // `origin/feature/x` is the remote copy of `feature/x`.
    if (
      hashes.length === 0 &&
      branches.some((branch) => name === branch || name.endsWith(`/${branch}`))
    ) {
      ids.add(id)
    }
  }
  return [...ids]
}

// Long-lived branches count as "the default branch": work on them is not one feature's.
const INTEGRATION_BRANCH =
  /^refs\/(?:heads|remotes\/[^/]+)\/(?:main|master|develop|development|dev|trunk)$/

/** Pushed refs when the repo has any; a repo with no remote falls back to its local branches. */
type RefScope = {
  refs: string[]
  logArg: '--remotes' | '--branches'
  defaultRef: string | null
  integration: string[]
}

async function refScope(repoPath: string): Promise<RefScope> {
  const list = async (prefix: string): Promise<string[]> =>
    (await git(repoPath, ['for-each-ref', '--format=%(refname)', prefix]))
      .split('\n')
      .map((ref) => ref.trim())
      .filter((ref) => ref && !ref.endsWith('/HEAD'))
  const remotes = await list('refs/remotes')
  const refs = remotes.length > 0 ? remotes : await list('refs/heads')
  const defaultRef = refs.length > 0 ? await getDefaultBaseRefAsync(repoPath) : null
  return {
    refs,
    logArg: remotes.length > 0 ? '--remotes' : '--branches',
    defaultRef,
    integration: refs.filter((ref) => INTEGRATION_BRANCH.test(ref))
  }
}

/** Issue id → hashes on matching branches that no integration branch it was not merged into has. */
async function branchCommits(
  repoPath: string,
  scope: RefScope,
  filters: string[],
  hints: WeeklyReportCommitHints
): Promise<Map<number, Set<string>>> {
  const refs = scope.refs.flatMap((ref) => {
    const ids = refIssueIds(ref.replace(/^refs\/(?:heads|remotes)\//, ''), hints)
    return ids.length === 0 ? [] : [{ ref, ids }]
  })
  const out = new Map<number, Set<string>>()
  // Without a default branch "unique to the branch" is undefined, so branch matching is skipped.
  const { defaultRef, integration } = scope
  if (!defaultRef) {
    return out
  }
  await mapWithConcurrency(refs, BRANCH_CONCURRENCY, async ({ ref, ids }) => {
    // A branch based on develop must not inherit develop's commits, unless it was merged there.
    const containing = integration.length
      ? await git(repoPath, [
          'for-each-ref',
          '--contains',
          ref,
          '--format=%(refname)',
          ...integration
        ])
      : ''
    const merged = new Set(containing.split('\n').map((r) => r.trim()))
    const excluded = [defaultRef, ...integration.filter((r) => !merged.has(r))]
    const stdout = await git(repoPath, [
      'log',
      ref,
      '--not',
      ...excluded,
      ...filters,
      '--format=%H'
    ])
    const found = stdout
      .split('\n')
      .map((hash) => hash.trim())
      .filter(Boolean)
    for (const id of ids) {
      out.set(id, new Set([...(out.get(id) ?? []), ...found]))
    }
  })
  return out
}

/** Hash → the non-integration branch a commit was reached through. */
async function commitBranches(
  repoPath: string,
  scope: RefScope,
  filters: string[]
): Promise<Map<string, string>> {
  const excluded = [...(scope.defaultRef ? [scope.defaultRef] : []), ...scope.integration]
  if (excluded.length === 0) {
    return new Map()
  }
  const args = ['log', scope.logArg, '--not', ...excluded, ...filters, '--source']
  return new Map(
    (await git(repoPath, [...args, '--format=%H%x1f%S'])).split('\n').flatMap((line) => {
      const [hash, source] = line.split('\x1f')
      return hash?.trim() && source?.trim() ? [[hash.trim(), source.trim()] as const] : []
    })
  )
}

type RepoScan = {
  commits: WeeklyReportGitCommit[]
  branches: Map<number, Set<string>>
  branchOf: Map<string, string>
}

async function scanRepo(
  repo: WeeklyReportRepo,
  range: GitRange,
  hints: WeeklyReportCommitHints
): Promise<RepoScan | null> {
  const email = (await git(repo.path, ['config', '--default', '', '--get', 'user.email'])).trim()
  if (!email) {
    return null
  }
  const filters = [
    '--no-merges',
    // Committer date >= author date, so this only prefilters; no --until, as a later rebase
    // would push an in-range commit's committer date past it.
    `--since=${range.since}`,
    // Fixed string with brackets so a@x.com does not also match ba@x.com.
    '--fixed-strings',
    `--author=<${email}>`
  ]
  const scope = await refScope(repo.path)
  // Pushed commits only; local-only repos keep the old every-ref behavior.
  const logArg = scope.logArg === '--remotes' ? '--remotes' : '--all'
  const [since, until] = [Date.parse(range.since), Date.parse(range.until)]
  const commits = parseLog(
    await git(repo.path, ['log', logArg, ...filters, LOG_FORMAT]),
    repo.displayName
  ).filter((c) => Date.parse(c.committedOn) >= since && Date.parse(c.committedOn) < until)
  if (commits.length === 0) {
    return { commits, branches: new Map(), branchOf: new Map() }
  }
  const [branches, branchOf] = await Promise.all([
    branchCommits(repo.path, scope, filters, hints),
    commitBranches(repo.path, scope, filters)
  ])
  return { commits, branches, branchOf }
}

function unlinkedCommits(
  commits: readonly WeeklyReportGitCommit[],
  byIssue: ReadonlyMap<number, readonly WeeklyReportCommit[]>,
  branchOf: ReadonlyMap<string, string>
): WeeklyReportUnlinkedCommit[] {
  const linked = new Set([...byIssue.values()].flatMap((list) => list.map((c) => c.hash)))
  return commits
    .filter((c) => !linked.has(c.hash))
    .map(({ hash, subject, committedOn, repo }) => ({
      hash,
      subject,
      committedOn,
      repo,
      branch: branchOf.get(hash) ?? null
    }))
}

/**
 * The viewer's commits in range, keyed by the Redmine issue they belong to.
 * Description hints only widen matching; the author filter still limits it to the viewer.
 * A failing repo is logged and skipped so the report still renders.
 */
export async function collectWeeklyReportCommits(
  repos: readonly WeeklyReportRepo[],
  range: GitRange,
  hints: WeeklyReportCommitHints = new Map()
): Promise<{
  byIssue: Map<number, WeeklyReportCommit[]>
  unlinked: WeeklyReportUnlinkedCommit[]
  repoCount: number
}> {
  const scans = await mapWithConcurrency(repos, REPO_CONCURRENCY, async (repo) => {
    try {
      return await scanRepo(repo, range, hints)
    } catch (error) {
      console.warn('[redmine] weekly report git scan skipped repo', {
        repo: repo.displayName,
        error: error instanceof Error ? error.message : String(error)
      })
      return null
    }
  })
  const commits: WeeklyReportGitCommit[] = []
  const branches = new Map<number, Set<string>>()
  const branchOf = new Map<string, string>()
  for (const scan of scans) {
    commits.push(...(scan?.commits ?? []))
    for (const [id, hashes] of scan?.branches ?? []) {
      branches.set(id, new Set([...(branches.get(id) ?? []), ...hashes]))
    }
    for (const [hash, branch] of scan?.branchOf ?? []) {
      branchOf.set(hash, branch)
    }
  }
  const byIssue = matchCommitsToIssues(
    commits,
    branches,
    new Map([...hints].map(([id, hint]) => [id, hint.hashes]))
  )
  return {
    byIssue,
    unlinked: unlinkedCommits(commits, byIssue, branchOf),
    repoCount: scans.filter(Boolean).length
  }
}
