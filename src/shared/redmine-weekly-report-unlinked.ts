// Pure bundling of the viewer's commits that no Redmine issue claims. No I/O.
import {
  commitSubjectType,
  reportSentenceKey,
  stripCommitType,
  type WeeklyReportCommit
} from './redmine-weekly-report-commits'

/** A pushed commit no issue claimed; `branch` is the non-integration ref it came from, if any. */
export type WeeklyReportUnlinkedCommit = WeeklyReportCommit & { branch: string | null }

/** One report line for work done outside any Redmine issue. */
export type WeeklyReportUnlinkedWork = {
  subject: string
  project: string
  tracker: string
  /** Latest commit in the item, ISO. */
  committedOn: string
  repo: string
}

const SKIPPED_TYPES = new Set(['chore', 'style', 'docs', 'test', 'ci', 'build'])
const REVERT = /^Revert "(.+)"$/

function trackerOf(type: string | null): string {
  return type === 'feat' ? '신규기능' : type === 'fix' ? '오류' : '기능개선'
}

/** Drops housekeeping types, merges and revert pairs that cancel out. */
function workCommits(commits: readonly WeeklyReportUnlinkedCommit[]): WeeklyReportUnlinkedCommit[] {
  const keys = new Set(commits.map((c) => reportSentenceKey(c.subject)))
  const revertTarget = (c: WeeklyReportUnlinkedCommit): string | null => {
    const match = REVERT.exec(c.subject.trim())
    return match ? reportSentenceKey(match[1]) : null
  }
  const reverted = new Set(commits.flatMap((c) => revertTarget(c) ?? []))
  return commits.filter((c) => {
    const type = commitSubjectType(c.subject)
    const target = revertTarget(c)
    return (
      !(type && SKIPPED_TYPES.has(type)) &&
      !/^merge\b/i.test(c.subject.trim()) &&
      !reverted.has(reportSentenceKey(c.subject)) &&
      !(target && keys.has(target))
    )
  })
}

/** One commit per subject (cherry-picks, rebased copies), preferring a copy on a branch. */
function uniqueBySubject(
  commits: readonly WeeklyReportUnlinkedCommit[],
  linkedSubjects: Iterable<string>
): WeeklyReportUnlinkedCommit[] {
  // Linked copies usually carry the `#id` that the unlinked copy lacks.
  const linked = new Set(
    [...linkedSubjects].map((s) => reportSentenceKey(stripCommitType(s).replace(/#\d+/g, '')))
  )
  const unique = new Map<string, WeeklyReportUnlinkedCommit>()
  for (const commit of commits) {
    const key = reportSentenceKey(stripCommitType(commit.subject))
    const existing = unique.get(key)
    if (key && !linked.has(key) && (!existing || (!existing.branch && commit.branch))) {
      unique.set(key, commit)
    }
  }
  return [...unique.values()]
}

function toWork(
  commits: readonly WeeklyReportUnlinkedCommit[],
  project: string
): WeeklyReportUnlinkedWork {
  // ponytail: title = first feat, else first fix, else first commit; branch names are not read.
  const title =
    commits.find((c) => commitSubjectType(c.subject) === 'feat') ??
    commits.find((c) => commitSubjectType(c.subject) === 'fix') ??
    commits[0]
  return {
    subject: stripCommitType(title.subject),
    project,
    tracker: trackerOf(commitSubjectType(title.subject)),
    committedOn: commits.at(-1)!.committedOn,
    repo: title.repo
  }
}

/**
 * Commits off an integration branch become one item per branch; the rest one item per commit.
 * `projectOf` maps a repo display name to the report project.
 */
export function bundleUnlinkedCommits(
  commits: readonly WeeklyReportUnlinkedCommit[],
  linkedSubjects: Iterable<string>,
  projectOf: (repo: string) => string
): WeeklyReportUnlinkedWork[] {
  const sorted = [...commits].sort((a, b) => Date.parse(a.committedOn) - Date.parse(b.committedOn))
  const groups = new Map<string, WeeklyReportUnlinkedCommit[]>()
  for (const commit of uniqueBySubject(workCommits(sorted), linkedSubjects)) {
    const key = commit.branch
      ? `${commit.repo}\0${commit.branch}`
      : `${commit.repo}\0#${commit.hash}`
    groups.set(key, [...(groups.get(key) ?? []), commit])
  }
  return [...groups.values()].map((group) => toWork(group, projectOf(group[0].repo)))
}

/** Repo → the project most of its linked commits' issues belong to. */
export function projectsByRepo(
  issues: readonly { project: string; commits?: readonly WeeklyReportCommit[] }[]
): Map<string, string> {
  const counts = new Map<string, Map<string, number>>()
  for (const issue of issues) {
    for (const { repo } of issue.commits ?? []) {
      const byProject = counts.get(repo) ?? new Map<string, number>()
      counts.set(repo, byProject.set(issue.project, (byProject.get(issue.project) ?? 0) + 1))
    }
  }
  return new Map(
    [...counts].map(([repo, byProject]) => [
      repo,
      [...byProject].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))[0][0]
    ])
  )
}
