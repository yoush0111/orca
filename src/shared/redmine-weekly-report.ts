// Pure weekly-report shaping (docs/weekly-report-process.md §Step 4–6). No I/O.
import {
  DEFAULT_WEEKLY_REPORT_FORMAT,
  fillWeeklyReportTemplate,
  formatWeeklyReportDate,
  type WeeklyReportFormat
} from './redmine-weekly-report-format'
import {
  cleanCommitSubject,
  reportSentenceKey,
  type WeeklyReportCommit
} from './redmine-weekly-report-commits'
import { summarizeRedmineNote } from './redmine-weekly-report-note'
import type { WeeklyReportUnlinkedWork } from './redmine-weekly-report-unlinked'

export { summarizeRedmineNote }

export type WeeklyReportNote = {
  text: string
  /** UTC ISO. */
  createdOn: string
  authorId: number | null
  authorName: string | null
  isPrivate: boolean
}

/** A status or progress edit from a journal's details. Status values are display names. */
export type WeeklyReportChange = {
  field: 'status' | 'progress'
  from: string | null
  to: string | null
  /** UTC ISO. */
  createdOn: string
}

export type WeeklyReportIssue = {
  id: number
  subject: string
  project: string
  tracker: string | null
  status: string | null
  doneRatio: number | null
  /** UTC ISO. */
  updatedOn: string
  /** Non-empty notes inside the report range, in created_on order. */
  notes: WeeklyReportNote[]
  // Optional: hosts that predate journal details or git matching omit them.
  /** In-range status/progress changes, in created_on order. */
  changes?: WeeklyReportChange[]
  /** The viewer's commits in range matched to this issue, oldest first. */
  commits?: WeeklyReportCommit[]
  /** Work items and 이슈/개선 rows parsed from the description template. */
  descriptionLines?: string[]
}

export type WeeklyReportTrackerGroup = {
  tracker: string
  issues: WeeklyReportIssue[]
  unlinked: WeeklyReportUnlinkedWork[]
}
export type WeeklyReportProjectGroup = { project: string; trackers: WeeklyReportTrackerGroup[] }

export type WeeklyReportRenderOptions = {
  baseUrl: string
  utcOffsetMinutes: number
  trackerNames: readonly string[]
  viewerId: number | null
  format?: WeeklyReportFormat
}

export const DEFAULT_REDMINE_TRACKER_NAMES = ['신규기능', '오류', '기능개선', '지원']
const NO_TRACKER = '기타'
const LEADING_TAG = /^\s*\[([^\]]+)\]\s*/

/** Strips leading tracker tags only; the first non-tracker tag is domain content and stays. */
export function cleanRedmineSubject(subject: string, trackerNames: readonly string[]): string {
  let rest = subject
  let match = LEADING_TAG.exec(rest)
  while (match && trackerNames.includes(match[1].trim())) {
    rest = rest.slice(match[0].length)
    match = LEADING_TAG.exec(rest)
  }
  return rest.trim()
}

function compareTrackers(a: string, b: string, order: readonly string[]): number {
  const rank = (tracker: string): number => {
    const fixed = order.indexOf(tracker)
    if (fixed !== -1) {
      return fixed
    }
    return tracker === NO_TRACKER ? order.length + 1 : order.length
  }
  return rank(a) - rank(b) || a.localeCompare(b, 'ko')
}

/** Project (가나다) → tracker order → updated_on ascending; unlinked work after the issues. */
export function groupWeeklyReportIssues(
  issues: readonly WeeklyReportIssue[],
  trackerOrder: readonly string[] = DEFAULT_WEEKLY_REPORT_FORMAT.trackerOrder,
  unlinked: readonly WeeklyReportUnlinkedWork[] = []
): WeeklyReportProjectGroup[] {
  type Bucket = { issues: WeeklyReportIssue[]; unlinked: WeeklyReportUnlinkedWork[] }
  const byProject = new Map<string, Map<string, Bucket>>()
  const bucket = (project: string, tracker: string): Bucket => {
    const trackers = byProject.get(project) ?? new Map<string, Bucket>()
    byProject.set(project, trackers)
    const found = trackers.get(tracker) ?? { issues: [], unlinked: [] }
    trackers.set(tracker, found)
    return found
  }
  for (const issue of issues) {
    bucket(issue.project, issue.tracker?.trim() || NO_TRACKER).issues.push(issue)
  }
  for (const work of unlinked) {
    bucket(work.project, work.tracker).unlinked.push(work)
  }
  const byTime =
    <T>(at: (item: T) => string) =>
    (x: T, y: T) =>
      Date.parse(at(x)) - Date.parse(at(y))
  return [...byProject.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'ko'))
    .map(([project, trackers]) => ({
      project,
      trackers: [...trackers.entries()]
        .sort(([a], [b]) => compareTrackers(a, b, trackerOrder))
        .map(([tracker, grouped]) => ({
          tracker,
          issues: grouped.issues.sort(byTime((i: WeeklyReportIssue) => i.updatedOn)),
          unlinked: grouped.unlinked.sort(byTime((w: WeeklyReportUnlinkedWork) => w.committedOn))
        }))
    }))
}

function isNoteIncluded(
  note: WeeklyReportNote,
  format: WeeklyReportFormat,
  viewerId: number | null
): boolean {
  if (!format.includeComments || (note.isPrivate && !format.includePrivateNotes)) {
    return false
  }
  return format.includeOthersComments || note.authorId === viewerId
}

type DateFormatter = (iso: string) => string
/** True when a line adds something; false for a repeat of, or near-copy of, an earlier line. */
type LineFilter = (text: string) => boolean

const MIN_CONTAINED_KEY = 6

/** Within one issue, a line is dropped when its key equals, contains or is contained in an earlier one. */
function createLineFilter(): LineFilter {
  const keys: string[] = []
  return (text) => {
    const key = reportSentenceKey(text)
    const repeats = keys.some(
      (k) =>
        k === key ||
        (Math.min(k.length, key.length) >= MIN_CONTAINED_KEY &&
          (k.includes(key) || key.includes(k)))
    )
    if (!key || repeats) {
      return false
    }
    keys.push(key)
    return true
  }
}

function describeChange({ field, from, to }: WeeklyReportChange): string {
  return field === 'status'
    ? `상태 ${from ?? '?'}→${to ?? '?'}`
    : `진행률 ${from ?? '0'}→${to ?? '0'}%`
}

/** Several edits of one field in the period read as first value → last value. */
function collapseChanges(changes: readonly WeeklyReportChange[]): WeeklyReportChange[] {
  const byField = new Map<WeeklyReportChange['field'], WeeklyReportChange>()
  for (const change of changes) {
    const first = byField.get(change.field)
    byField.set(change.field, first ? { ...change, from: first.from } : change)
  }
  return [...byField.values()].filter((c) => c.from !== c.to)
}

/** Comment and change lines in time order. */
function renderRedmineLines(
  issue: WeeklyReportIssue,
  options: WeeklyReportRenderOptions,
  format: WeeklyReportFormat,
  keep: LineFilter
): string[] {
  const entries: { at: string; text: string; author: string }[] = []
  for (const note of issue.notes) {
    const comment = isNoteIncluded(note, format, options.viewerId)
      ? summarizeRedmineNote(note.text, format.commentMaxChars)
      : ''
    if (comment && keep(comment)) {
      entries.push({ at: note.createdOn, text: comment, author: note.authorName ?? '' })
    }
  }
  if (format.includeChanges) {
    for (const change of collapseChanges(issue.changes ?? [])) {
      entries.push({ at: change.createdOn, text: describeChange(change), author: '' })
    }
  }
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const date = (iso: string): string =>
    formatWeeklyReportDate(iso, options.utcOffsetMinutes, format.dateFormat)
  return entries.map((entry) =>
    fillWeeklyReportTemplate(format.commentTemplate, {
      comment: entry.text,
      author: entry.author,
      date: date(entry.at)
    })
  )
}

function renderCommitLines(
  issue: WeeklyReportIssue,
  format: WeeklyReportFormat,
  keep: LineFilter,
  date: DateFormatter
): string[] {
  if (!format.includeCommits) {
    return []
  }
  const lines: string[] = []
  for (const commit of issue.commits ?? []) {
    const subject = cleanCommitSubject(commit.subject, issue.id)
    if (!keep(subject)) {
      continue
    }
    lines.push(
      fillWeeklyReportTemplate(format.commitTemplate, {
        subject,
        hash: commit.hash.slice(0, 7),
        repo: commit.repo,
        date: date(commit.committedOn)
      })
    )
    const body = format.includeCommitBody ? (commit.body ?? []) : []
    for (const line of body.filter(keep)) {
      lines.push(fillWeeklyReportTemplate(format.commitBodyTemplate, { line }))
    }
  }
  return lines
}

function renderIssue(
  issue: WeeklyReportIssue,
  options: WeeklyReportRenderOptions,
  format: WeeklyReportFormat
): string {
  const date = (iso: string): string =>
    formatWeeklyReportDate(iso, options.utcOffsetMinutes, format.dateFormat)
  // Description, then comments, then commits: the first wording of a sentence wins.
  const keep = createLineFilter()
  const description = (format.includeDescription ? (issue.descriptionLines ?? []) : []).filter(keep)
  return [
    fillWeeklyReportTemplate(format.issueTemplate, {
      subject: format.stripTrackerTags
        ? cleanRedmineSubject(issue.subject, options.trackerNames)
        : issue.subject.trim(),
      id: String(issue.id),
      url: `${options.baseUrl}/issues/${issue.id}`,
      date: date(issue.updatedOn),
      progress: issue.doneRatio === null ? '??' : String(issue.doneRatio),
      status: issue.status ?? '',
      tracker: issue.tracker ?? NO_TRACKER,
      project: issue.project
    }),
    ...description.map((line) => fillWeeklyReportTemplate(format.descriptionTemplate, { line })),
    ...renderRedmineLines(issue, options, format, keep),
    ...renderCommitLines(issue, format, keep, date)
  ].join('\n')
}

function renderUnlinked(
  work: WeeklyReportUnlinkedWork,
  options: WeeklyReportRenderOptions,
  format: WeeklyReportFormat
): string {
  return fillWeeklyReportTemplate(format.unlinkedTemplate, {
    subject: work.subject,
    date: formatWeeklyReportDate(work.committedOn, options.utcOffsetMinutes, format.dateFormat),
    repo: work.repo,
    tracker: work.tracker,
    project: work.project
  })
}

/** Body only — no title or preamble. Empty string when there is nothing to report. */
export function renderWeeklyReport(
  issues: readonly WeeklyReportIssue[],
  options: WeeklyReportRenderOptions,
  unlinked: readonly WeeklyReportUnlinkedWork[] = []
): string {
  const format = options.format ?? DEFAULT_WEEKLY_REPORT_FORMAT
  const groups = groupWeeklyReportIssues(
    issues,
    format.trackerOrder,
    format.includeUnlinkedCommits ? unlinked : []
  )
  if (groups.length === 0) {
    return ''
  }
  const blocks = groups.map((group) =>
    [
      fillWeeklyReportTemplate(format.projectTemplate, { project: group.project }),
      '',
      group.trackers
        .map((tracker) =>
          [
            fillWeeklyReportTemplate(format.trackerTemplate, { tracker: tracker.tracker }),
            ...tracker.issues.map((i) => renderIssue(i, options, format)),
            ...tracker.unlinked.map((w) => renderUnlinked(w, options, format))
          ].join('\n')
        )
        .join('\n\n')
    ].join('\n')
  )
  return `${blocks.join('\n\n')}\n`
}
