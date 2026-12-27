import { useCallback, useEffect, useMemo, useState } from 'react'
import { appStoreActions } from '@/store/actions'
import type { TaskPageGroups } from './task-page/task-page-groups'
import { buildRedmineTaskSourceContext } from '@/components/redmine-task-source-context'
import { getNewWorkspaceDialogEligibleRepos } from '../../../shared/new-workspace/new-workspace-dialog-repo'
import { buildRedmineWorkspaceSource } from '../../../shared/new-workspace/workspace-source'
import { resolveRedmineRepoId } from '../../../shared/redmine-project-repo-map'
import type { RedmineIssue, RedmineProject } from '../../../shared/redmine-types'
import { redmineWorkspaceSeedName } from '../../../shared/redmine-workspace-name'

export function useTaskPageRedmineState(
  groups: Pick<TaskPageGroups, 'taskPage' | 'repoCatalog' | 'providerStatus' | 'sourceHosts'>
) {
  const { settings } = groups.taskPage
  const { repos } = groups.repoCatalog
  const { redmineStatus, redmineStatusReady } = groups.providerStatus
  const { accountBackedTaskSourceHostId, fallbackTaskSourceProjectId } = groups.sourceHosts
  const [redmineConnectOpen, setRedmineConnectOpen] = useState(false)
  const [redmineProjects, setRedmineProjects] = useState<RedmineProject[]>([])

  useEffect(() => {
    if (!redmineStatusReady) {
      void appStoreActions.checkRedmineConnection()
    }
  }, [redmineStatusReady])

  const redmineTaskSourceContext = useMemo(
    () =>
      buildRedmineTaskSourceContext({
        projectId: fallbackTaskSourceProjectId,
        hostId: accountBackedTaskSourceHostId,
        baseUrl: redmineStatus.connection?.baseUrl ?? null
      }),
    [accountBackedTaskSourceHostId, fallbackTaskSourceProjectId, redmineStatus.connection]
  )

  const handleUseRedmineItem = useCallback(
    (issue: RedmineIssue): void => {
      const mappedRepoId = resolveRedmineRepoId({
        map: settings?.redmineProjectRepoMap,
        projectId: issue.project?.id ?? null,
        projects: redmineProjects,
        eligibleRepoIds: getNewWorkspaceDialogEligibleRepos(repos).map((repo) => repo.id)
      })
      appStoreActions.openModal('new-workspace-composer', {
        linkedWorkItem: buildRedmineWorkspaceSource(issue),
        taskSourceContext: redmineTaskSourceContext,
        prefilledName: redmineWorkspaceSeedName(issue),
        ...(mappedRepoId ? { initialRepoId: mappedRepoId } : {}),
        telemetrySource: 'sidebar'
      })
    },
    [redmineProjects, redmineTaskSourceContext, repos, settings?.redmineProjectRepoMap]
  )

  return {
    redmineConnectOpen,
    setRedmineConnectOpen,
    setRedmineProjects,
    redmineTaskSourceContext,
    handleUseRedmineItem
  }
}
