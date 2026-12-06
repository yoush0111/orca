import { defineMethod } from '../core'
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
    permission: 'accounts-admin',
    share: 'not-shared',
    params: RedmineConnect,
    handler: async (params, { runtime }) =>
      runtime.redmineConnect({ baseUrl: params.baseUrl.trim(), apiKey: params.apiKey.trim() })
  }),
  defineMethod({
    name: 'redmine.disconnect',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineDisconnect()
  }),
  defineMethod({
    name: 'redmine.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineStatus()
  }),
  defineMethod({
    name: 'redmine.testConnection',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineTestConnection()
  }),
  defineMethod({
    name: 'redmine.listIssues',
    permission: 'workspace',
    share: 'not-shared',
    params: RedmineIssueQuery,
    handler: async (params, { runtime }) => runtime.redmineListIssues(params ?? {})
  }),
  defineMethod({
    name: 'redmine.listProjects',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineListProjects()
  }),
  defineMethod({
    name: 'redmine.listStatuses',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.redmineListStatuses()
  }),
  defineMethod({
    name: 'redmine.issueShow',
    permission: 'workspace',
    share: 'not-shared',
    params: RedmineIssueId,
    handler: async (params, { runtime }) => runtime.redmineIssueShow(params.id)
  }),
  defineMethod({
    name: 'redmine.issueAddNote',
    permission: 'workspace',
    share: 'not-shared',
    params: RedmineIssueNote,
    handler: async (params, { runtime }) => runtime.redmineIssueAddNote(params.id, params.notes)
  }),
  defineMethod({
    name: 'redmine.weeklyReport',
    permission: 'workspace',
    share: 'not-shared',
    params: RedmineWeeklyReportQuery,
    handler: async (params, { runtime }) => runtime.redmineWeeklyReport(params)
  })
]
