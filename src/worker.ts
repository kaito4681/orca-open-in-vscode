import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'

const REMOTE_SSH_HOST = 'lab'

const APP_CLI = 'Visual Studio Code.app/Contents/Resources/app/bin/code'

function findCode(): string | null {
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter),
    '/opt/homebrew/bin',
    '/usr/local/bin'
  ]
  const candidates = [
    ...dirs.filter(Boolean).map((dir) => join(dir, 'code')),
    join('/Applications', APP_CLI),
    join(homedir(), 'Applications', APP_CLI)
  ]
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
    }
  }
  return null
}

function run(executable: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: 'ignore' })
    child.once('error', reject)
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`code exited with ${code}`))
    )
  })
}

export default function activate(orca: OrcaWorkerApi): void {
  const notify = (title: string, body: string) =>
    orca.host.call('notifications.show', { title, body }).catch(() => undefined)

  orca.commands.register('openInVscode', async () => {
    try {
      const context = await orca.host.call('workspace.readContext', {})
      if (!context?.workspaceId) {
        await notify('Open in VS Code', 'No workspace is focused.')
        return
      }
      const { workspaces } = await orca.host.call('workspace.list', {})
      const workspace = workspaces.find((entry) => entry.id === context.workspaceId)
      if (!workspace?.path) {
        await notify('Open in VS Code', 'Could not find the focused workspace.')
        return
      }

      const code = findCode()
      if (!code) {
        await notify('Open in VS Code', 'The code CLI was not found.')
        return
      }

      const hostId = workspace.hostId ?? 'local'
      const args = hostId.startsWith('runtime:')
        ? ['--remote', `ssh-remote+${REMOTE_SSH_HOST}`]
        : []
      if (hostId.startsWith('ssh:')) {
        await notify('Open in VS Code', 'Use Open in for SSH workspaces.')
        return
      }
      orca.log(`opening ${workspace.path} on ${hostId}`)
      await run(code, [...args, '--', workspace.path])
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`failed: ${message}`)
      await notify('Open in VS Code failed', message)
    }
  })
}
