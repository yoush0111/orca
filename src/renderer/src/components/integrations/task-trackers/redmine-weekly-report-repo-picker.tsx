import { useMemo } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import { isGitRepoKind } from '../../../../../shared/repository/repo-kind'
import { SettingsSubsectionHeader } from '../../settings/form-controls/SettingsFormControls'

/** Which registered git repos the weekly report scans for the viewer's commits. */
export function RedmineWeeklyReportRepoPicker(): React.JSX.Element {
  const t = useTranslate()
  const repos = useAppStoreKey('repos')
  const selected = useAppStoreKey('settings', (s) => s?.redmineWeeklyReportRepoIds)
  // Same filter as the main-side scan: only local git repos can be read.
  const gitRepos = useMemo(
    () =>
      repos.filter(
        (repo) => isGitRepoKind(repo) && getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID
      ),
    [repos]
  )
  const isChecked = (id: string): boolean => !selected || selected.includes(id)

  const toggle = (id: string, checked: boolean): void => {
    const current = gitRepos.map((repo) => repo.id).filter(isChecked)
    void appStoreActions.updateSettings({
      redmineWeeklyReportRepoIds: checked
        ? [...current, id]
        : current.filter((repoId) => repoId !== id)
    })
  }

  return (
    <div className="space-y-2">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.redmine.integration.card.weeklyReportReposTitle',
          'Weekly report repositories'
        )}
        description={t(
          'auto.components.settings.redmine.integration.card.weeklyReportReposDescription',
          'Only checked repositories are scanned for your pushed commits.'
        )}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        {gitRepos.map((repo) => (
          <div key={repo.id} className="flex min-w-0 items-center gap-2">
            <Checkbox
              id={`weekly-report-repo-${repo.id}`}
              checked={isChecked(repo.id)}
              onCheckedChange={(next) => toggle(repo.id, next === true)}
            />
            <Label htmlFor={`weekly-report-repo-${repo.id}`} title={repo.path}>
              <span className="min-w-0 truncate">{repo.displayName}</span>
            </Label>
          </div>
        ))}
      </div>
    </div>
  )
}
