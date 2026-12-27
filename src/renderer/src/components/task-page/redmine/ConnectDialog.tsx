import type { TaskPageGroups } from '../task-page-groups'
import { RedmineConnectDialog } from '@/components/redmine-connect-dialog'

export function TaskPageRedmineConnectDialog({
  groups
}: {
  groups: TaskPageGroups
}): React.JSX.Element {
  const { redmineConnectOpen, setRedmineConnectOpen } = groups.redmineTasks
  return <RedmineConnectDialog open={redmineConnectOpen} onOpenChange={setRedmineConnectOpen} />
}
