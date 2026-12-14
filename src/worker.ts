// Opens the focused workspace in VS Code.
// Workspaces on a Remote Orca Server open over Remote-SSH; local ones open directly.
// The worker runs inside the desktop app, so it can start the local `code` CLI.
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'

const TITLE = 'Open in VS Code'
const APP_CLI = 'Visual Studio Code.app/Contents/Resources/app/bin/code'

// Apps started from the GUI do not inherit the shell PATH, so also look in common places.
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
      // Try the next candidate.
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
        await notify(TITLE, 'No workspace is focused.')
        return
      }
      const { workspaces } = await orca.host.call('workspace.list', {})
      const workspace = workspaces.find((entry) => entry.id === context.workspaceId)
      if (!workspace?.path) {
        await notify(TITLE, 'Could not find the focused workspace.')
        return
      }

      const hostId = workspace.hostId ?? 'local'
      if (hostId.startsWith('ssh:')) {
        await notify(TITLE, 'Use Open in for SSH workspaces.')
        return
      }
      const args: string[] = []
      if (hostId.startsWith('runtime:')) {
        const { settings } = await orca.host.call('settings.get', {})
        const sshHost = String(settings.remoteSshHost ?? '').trim()
        if (!sshHost) {
          await notify(TITLE, 'Set "SSH host for Remote Orca Servers" in the plugin settings.')
          return
        }
        args.push('--remote', `ssh-remote+${sshHost}`)
      }

      const code = findCode()
      if (!code) {
        await notify(TITLE, 'The code CLI was not found.')
        return
      }
      orca.log(`opening ${workspace.path} on ${hostId}`)
      await run(code, [...args, '--', workspace.path])
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`failed: ${message}`)
      await notify(`${TITLE} failed`, message)
    }
  })
}
