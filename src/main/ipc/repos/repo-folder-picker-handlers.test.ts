import { describe, expect, it, vi } from 'vitest'
import { BrowserWindow } from 'electron'
import type { Repo } from '../../../shared/repository/repo-types'
import { registerRepoFolderPickerHandlers } from './repo-folder-picker-handlers'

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

describe('repo folder pickers', () => {
  it('open beside the newest local project, ignoring newer remote projects', async () => {
    const repos = [
      repo('/Users/me/old/alpha', 1),
      repo('/Users/me/code/beta', 2),
      repo('/home/me/remote/gamma', 3, 'ssh-box')
    ]
    registerRepoFolderPickerHandlers(new BrowserWindow(), {
      getRepos: () => repos,
      getUI: () => ({}),
      updateUI: () => {}
    })

    for (const channel of ['repos:pickFolder', 'repos:pickFolders', 'repos:pickDirectory']) {
      showDialog.mockClear()
      await handlers.get(channel)!({ sender: {} })
      expect(showDialog.mock.calls[0]?.[0]).toMatchObject({ defaultPath: '/Users/me/code' })
    }
  })

  it('reopen beside the last picked folder', async () => {
    let ui: { lastProjectPickerParent?: string } = {}
    registerRepoFolderPickerHandlers(new BrowserWindow(), {
      getRepos: () => [repo('/Users/me/code/beta', 2)],
      getUI: () => ui,
      updateUI: (patch: { lastProjectPickerParent?: string }) => {
        ui = { ...ui, ...patch }
      }
    })

    showDialog.mockResolvedValueOnce({ canceled: false, filePaths: ['/Users/me/picked/alpha'] })
    await handlers.get('repos:pickFolder')!({ sender: {} })
    showDialog.mockClear()
    await handlers.get('repos:pickFolders')!({ sender: {} })
    expect(showDialog.mock.calls[0]?.[0]).toMatchObject({ defaultPath: '/Users/me/picked' })
  })
})
