// Rule-based one-line summary of a Redmine note for the weekly report. No I/O.
import { DEFAULT_WEEKLY_REPORT_FORMAT } from './redmine-weekly-report-format'

function stripInlineMarkup(line: string): string {
  return (
    line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/![<>=]?[^\s!]+!/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/"([^"]+)":\S+/g, '$1')
      .replace(/^\s*(?:h[1-6]\.|#{1,6}|[*\-+]|\d+\.)\s+/, '')
      // Word-bounded so identifiers like snake_case or C++ survive.
      .replace(/(^|\s)(\*\*|__|\*|_|@|`|~~|\+)(\S(?:.*?\S)?)\2(?=$|\s|[.,!?)])/g, '$1$3')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

// Bookkeeping a note line can carry instead of work: status/progress, time spent, hashes,
// branches, merge/push and test tallies. A line left with no words after removing them is skipped.
const BOOKKEEPING = [
  /\b[0-9a-f]{7,40}\b/gi,
  /(?:진행률|진척률|진척도|상태|status|progress|done ratio)\s*(?:변경)?/gi,
  /\d+\s*%/g,
  /(?:공수|소요)\s*:?\s*[\d.]+\s*(?:h|m|hr|min|분|시간)?/gi,
  /\b[\d.]+\s*(?:h|m|hr|min)\b|[\d.]+\s*(?:분|시간)/gi,
  /테스트\s*\d+\s*(?:건|개)?\s*(?:모두\s*)?통과|\d+\s*(?:tests?)?\s*passed/gi,
  /\b(?:origin\/)?(?:feature|bugfix|hotfix|release)\/\S+/gi,
  /\b(?:origin|develop|main|master|branch|commit|merged?|push(?:ed)?|PR|MR|done|resolved|closed|in progress)\b/gi,
  /커밋|브랜치|머지|원격|로컬|병합|푸시|반영|개발\s*완료|개발\s*중|작업\s*완료|작업\s*중|진행\s*중|완료|진행|신규|해결|종료|보류|반려|피드백|검토\s*요청/g,
  /#\d+/g
]

function isBookkeepingLine(line: string): boolean {
  const rest = BOOKKEEPING.reduce((text, pattern) => text.replace(pattern, ' '), line)
  return (rest.match(/\p{L}/gu) ?? []).length < 2
}

/** Rule-based one-liner (spec §Step 4 method B): drop quotes/code/images/markup, keep the first line. */
export function summarizeRedmineNote(
  notes: string,
  maxChars = DEFAULT_WEEKLY_REPORT_FORMAT.commentMaxChars
): string {
  const withoutBlocks = notes
    .replace(/\r\n?/g, '\n')
    .replace(/```[\s\S]*?(?:```|$)/g, '\n')
    .replace(/<pre>[\s\S]*?(?:<\/pre>|$)/gi, '\n')
  for (const rawLine of withoutBlocks.split('\n')) {
    if (/^\s*(?:>|bq\.)/.test(rawLine)) {
      continue
    }
    const line = stripInlineMarkup(rawLine)
    if (!line || isBookkeepingLine(line)) {
      continue
    }
    const chars = Array.from(line)
    return chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : line
  }
  return ''
}
