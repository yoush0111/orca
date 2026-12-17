import { describe, expect, it } from 'vitest'
import {
  bundleUnlinkedCommits,
  projectsByRepo,
  type WeeklyReportUnlinkedCommit
} from './redmine-weekly-report-unlinked'

let seq = 0
function commit(
  subject: string,
  branch: string | null = null,
  day = 3
): WeeklyReportUnlinkedCommit {
  seq += 1
  return {
    hash: `h${seq}`,
    subject,
    committedOn: `2026-10-0${day}T00:00:00Z`,
    repo: 'app',
    branch
  }
}

describe('bundleUnlinkedCommits', () => {
  it('bundles per branch, keeps default-branch commits apart and drops noise', () => {
    const work = bundleUnlinkedCommits(
      [
        commit('refactor: 정리', 'origin/feature/login', 2),
        commit('feat: 소셜 로그인', 'origin/feature/login', 3),
        commit('fix: 토큰 만료', 'origin/feature/login', 4),
        // Rebased copy of a branch commit on develop.
        commit('feat: 소셜 로그인', null, 5),
        commit('fix: 목록 정렬 오류', null, 3),
        commit('perf: 캐시 적용', null, 4),
        commit('chore: deps 갱신'),
        commit('docs: README'),
        commit('Merge branch develop'),
        commit('feat: 실험 기능', null, 2),
        commit('Revert "feat: 실험 기능"', null, 3),
        // Already listed under an issue through another hash.
        commit('feat: 알림 재설계')
      ],
      ['feat(noti): 알림 재설계 #5969'],
      () => '케어포미'
    )
    expect(work.map((w) => [w.tracker, w.subject, w.committedOn.slice(0, 10)])).toEqual([
      ['신규기능', '소셜 로그인', '2026-10-04'],
      ['오류', '목록 정렬 오류', '2026-10-03'],
      ['기능개선', '캐시 적용', '2026-10-04']
    ])
  })
})

describe('projectsByRepo', () => {
  it('picks the project most linked commits of a repo belong to', () => {
    const c = { hash: 'x', subject: 's', committedOn: '', repo: 'app' }
    expect(
      projectsByRepo([
        { project: 'B', commits: [c] },
        { project: 'A', commits: [c, c] }
      ]).get('app')
    ).toBe('A')
  })
})
