import type { TaskPageGroups } from '../task-page-groups'
import { TaskPageRedminePanel } from '@/components/task-page-redmine-panel'

export function TaskPageRedmineContent({ groups }: { groups: TaskPageGroups }): React.JSX.Element {
  const { hideTaskSource } = groups.listOptions
  const {
    setRedmineConnectOpen,
    setRedmineProjects,
    handleUseRedmineItem,
    redmineTaskSourceContext
  } = groups.redmineTasks
  return (
    <TaskPageRedminePanel
      onConnectRequest={() => setRedmineConnectOpen(true)}
      onHideProvider={() => hideTaskSource('redmine', 'Redmine')}
      onStartWorkspace={handleUseRedmineItem}
      onProjectsLoaded={setRedmineProjects}
      sourceContext={redmineTaskSourceContext}
    />
  )
}
