import { defineMethod, notShared } from '../core'
import {
  RedmineConnect,
  RedmineIssueId,
  RedmineIssueNote,
  RedmineIssueQuery,
  RedmineWeeklyReportQuery
} from '../../../../shared/rpc-contract/redmine-params'

export const REDMINE_METHODS = [
  defineMethod({
    name: 'redmine.connect',
    ...notShared('accounts-admin'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: RedmineConnect,
    handler: async (params, { runtime }) =>
      runtime.redmineConnect({ baseUrl: params.baseUrl.trim(), apiKey: params.apiKey.trim() })
  }),
  defineMethod({
    name: 'redmine.disconnect',
    ...notShared('accounts-admin'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineDisconnect()
  }),
  defineMethod({
    name: 'redmine.status',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineStatus()
  }),
  defineMethod({
    name: 'redmine.testConnection',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineTestConnection()
  }),
  defineMethod({
    name: 'redmine.listIssues',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: RedmineIssueQuery,
    handler: async (params, { runtime }) => runtime.redmineListIssues(params ?? {})
  }),
  defineMethod({
    name: 'redmine.listProjects',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineListProjects()
  }),
  defineMethod({
    name: 'redmine.listStatuses',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineListStatuses()
  }),
  defineMethod({
    name: 'redmine.issueShow',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: RedmineIssueId,
    handler: async (params, { runtime }) => runtime.redmineIssueShow(params.id)
  }),
  defineMethod({
    name: 'redmine.issueAddNote',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: RedmineIssueNote,
    handler: async (params, { runtime }) => runtime.redmineIssueAddNote(params.id, params.notes)
  }),
  defineMethod({
    name: 'redmine.weeklyReport',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: RedmineWeeklyReportQuery,
    handler: async (params, { runtime }) => runtime.redmineWeeklyReport(params)
  })
]
