import { describe, expect, it, vi } from 'vitest'
import { BrowserWindow } from 'electron'
import type { Repo } from '../../../shared/repository/repo-types'
import {
  newestLocalProjectParent,
  registerRepoFolderPickerHandlers
} from './repo-folder-picker-handlers'

const { handlers, showDialog } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown) => Promise<unknown>>(),
  showDialog: vi.fn(
    async (_options: unknown): Promise<{ canceled: boolean; filePaths: string[] }> => ({
      canceled: true,
      filePaths: []
    })
  )
}))
vi.mock('electron', () => ({
  BrowserWindow: class {},
  ipcMain: {
    handle: (channel: string, handler: (event: unknown) => Promise<unknown>) =>
      handlers.set(channel, handler)
  }
}))
vi.mock('../dialogs/single-flight-open-dialog', () => ({ showSingleFlightOpenDialog: showDialog }))
vi.mock('../../window/app-window-routing', () => ({ resolveSenderWindow: () => null }))

function repo(path: string, addedAt: number, connectionId: string | null = null): Repo {
  return { id: path, path, displayName: path, badgeColor: '#000000', addedAt, connectionId }
}

const event = (() => {
  const mainFrame = {}
  return { sender: { isDestroyed: () => false, mainFrame }, senderFrame: mainFrame }
})()

describe('repo folder pickers', () => {
  it('open beside the newest local project, ignoring newer remote projects', async () => {
    const repos = [
      repo('/Users/me/old/alpha', 1),
      repo('/Users/me/code/beta', 2),
      repo('/home/me/remote/gamma', 3, 'ssh-box')
    ]
    registerRepoFolderPickerHandlers(
      () => new BrowserWindow(),
      () => newestLocalProjectParent(repos)
    )

    for (const channel of ['repos:pickFolder', 'repos:pickFolders', 'repos:pickDirectory']) {
      showDialog.mockClear()
      await handlers.get(channel)!(event)
      expect(showDialog.mock.calls[0]?.[0]).toMatchObject({ defaultPath: '/Users/me/code' })
    }
  })

  it('reopen beside the last picked folder', async () => {
    let lastParent: string | undefined
    registerRepoFolderPickerHandlers(
      () => new BrowserWindow(),
      () => lastParent ?? '/Users/me/code',
      undefined,
      (firstPath) => {
        lastParent = firstPath.slice(0, firstPath.lastIndexOf('/'))
      }
    )

    showDialog.mockResolvedValueOnce({ canceled: false, filePaths: ['/Users/me/picked/alpha'] })
    await handlers.get('repos:pickFolder')!(event)
    showDialog.mockClear()
    await handlers.get('repos:pickFolders')!(event)
    expect(showDialog.mock.calls[0]?.[0]).toMatchObject({ defaultPath: '/Users/me/picked' })
  })
})
