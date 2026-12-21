// Opens the focused workspace in VS Code.
// Workspaces on SSH targets and Remote Orca Servers open over Remote-SSH; local ones open directly.
// The worker runs inside the desktop app, so it can start the local `code` and `orca` CLIs.
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'

const TITLE = 'Open in VS Code'
const CODE_APP_CLI = 'Visual Studio Code.app/Contents/Resources/app/bin/code'
const ORCA_APP_CLI = 'Orca.app/Contents/Resources/bin/orca'

// Apps started from the GUI do not inherit the shell PATH, so also look in common places.
function findExecutable(name: string, extra: string[]): string | null {
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(homedir(), '.local', 'bin')
  ]
  const candidates = [...dirs.filter(Boolean).map((dir) => join(dir, name)), ...extra]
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

const findCode = () =>
  findExecutable('code', [
    join('/Applications', CODE_APP_CLI),
    join(homedir(), 'Applications', CODE_APP_CLI)
  ])

const findOrca = () =>
  findExecutable('orca', [
    join('/Applications', ORCA_APP_CLI),
    join(homedir(), 'Applications', ORCA_APP_CLI)
  ])

// Runs a command and resolves with its stdout; `timeoutMs` stops one that hangs.
function run(executable: string, args: string[], env = process.env, timeoutMs?: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { env, stdio: ['ignore', 'pipe', 'ignore'] })
    const timer = timeoutMs
      ? setTimeout(() => {
          child.kill()
          reject(new Error(`${executable} ${args.join(' ')} timed out`))
        }, timeoutMs)
      : undefined
    let stdout = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => (stdout += chunk))
    child.once('error', reject)
    child.once('close', (code) => {
      clearTimeout(timer)
      code === 0 ? resolve(stdout) : reject(new Error(`${executable} exited with ${code}`))
    })
  })
}

// A paired server that does not answer must not keep the command waiting.
const ORCA_CLI_TIMEOUT_MS = 15_000

type HostRow = { kind: string; id: string; name: string }

// Runs this machine's `orca` CLI and parses its JSON result.
async function orcaJson(args: string[]): Promise<any> {
  const orcaCli = findOrca()
  if (!orcaCli) throw new Error('The orca CLI was not found.')
  // Ask this machine's Orca, never a paired server a shell variable might select.
  const env = { ...process.env }
  for (const key of ['ORCA_ENVIRONMENT', 'ORCA_PAIRING_CODE', 'ORCA_REMOTE_PAIRING']) delete env[key]
  return JSON.parse(await run(orcaCli, [...args, '--json'], env, ORCA_CLI_TIMEOUT_MS))?.result
}

// Orca names an SSH target after its ~/.ssh/config host when it imports one, and
// `orca host list` maps the target id in `ssh:<id>` to that name.
async function sshTargetName(targetId: string): Promise<string | null> {
  const hosts: HostRow[] = (await orcaJson(['host', 'list']))?.hosts ?? []
  return hosts.find((host) => host.kind === 'ssh' && host.id === targetId)?.name ?? null
}

export type PairedEnvironment = {
  id: string
  name?: string
  preferredEndpointId?: string
  endpoints?: { id?: string; endpoint?: string }[]
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1'])

/**
 * The machine a paired Orca server runs on, from the address Orca dials it at (`ws://<host>:<port>`).
 * The preferred endpoint goes first. Loopback addresses (an SSH tunnel) and Relay endpoints name
 * no machine, and IPv6 addresses do not fit Remote-SSH's host field, so they are skipped.
 */
export function environmentHost(environment: PairedEnvironment): string | null {
  const endpoints = [...(environment.endpoints ?? [])].sort(
    (a, b) =>
      Number(b.id === environment.preferredEndpointId) - Number(a.id === environment.preferredEndpointId)
  )
  for (const { endpoint } of endpoints) {
    let url: URL
    try {
      url = new URL(endpoint ?? '')
    } catch {
      continue
    }
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') continue
    const host = url.hostname
    // An IPv6 address would put colons in Remote-SSH's `ssh-remote+<host>` authority.
    if (host.startsWith('[')) continue
    if (host && !LOOPBACK_HOSTS.has(host) && !host.startsWith('127.')) return host
  }
  return null
}

/**
 * The SSH host for a workspace on a paired Orca server. `hostId` is `runtime:<environment id>`,
 * or `runtime:` when the id is unknown; then every paired server must point at the same machine.
 */
export function remoteServerHost(hostId: string, environments: readonly PairedEnvironment[]): string | null {
  const environmentId = hostId.slice('runtime:'.length)
  const candidates = environmentId
    ? environments.filter((environment) => environment.id === environmentId)
    : environments
  const hosts = new Set(candidates.map(environmentHost))
  if (hosts.size !== 1) return null
  return [...hosts][0]
}

type ListedWorkspace = { id: string; path: string; hostId: string | null }
export type FocusedWorkspace = { path: string; hostId: string }

// The separators of Orca's worktree ids: `<repoId>::<path>`, and `::workspace:<uuid>` after the
// path of a folder workspace's extra session.
const WORKTREE_ID_SEPARATOR = '::'
const FOLDER_INSTANCE_SUFFIX = /::workspace:[0-9a-f-]{36}$/

/**
 * The path and host of the focused workspace. `workspace.list` lists only the workspaces this
 * Orca keeps itself (local and SSH targets). A workspace on a Remote Orca Server is missing from
 * it, and `workspace.readContext` names it by the server's raw id, `<repoId>::<path>`, which still
 * holds its path on the server.
 */
export function resolveFocusedWorkspace(
  workspaceId: string,
  workspaces: readonly ListedWorkspace[]
): FocusedWorkspace | null {
  const listed = workspaces.find((entry) => entry.id === workspaceId)
  if (listed) return listed.path ? { path: listed.path, hostId: listed.hostId ?? 'local' } : null
  // `identity:` and `folder:` ids hold no path.
  if (workspaceId.startsWith('identity:') || workspaceId.startsWith('folder:')) return null
  const separator = workspaceId.indexOf(WORKTREE_ID_SEPARATOR)
  if (separator <= 0) return null
  const path = workspaceId.slice(separator + WORKTREE_ID_SEPARATOR.length).replace(FOLDER_INSTANCE_SUFFIX, '')
  return path.startsWith('/') ? { path, hostId: 'runtime:' } : null
}

type ShownWorktree = { path?: string; hostId?: string | null } | null | undefined

/**
 * A focused workspace that `workspace.list` leaves out and whose id holds no path, such as a
 * folder workspace (`folder:<uuid>`) on a paired Orca server, looked up on each paired server.
 * Only a workspace on the server's own machine counts: one on an SSH target of that server is
 * not on the machine Remote-SSH reaches through the server's address.
 */
export async function findOnPairedServers(
  workspaceId: string,
  environments: readonly PairedEnvironment[],
  show: (environmentId: string, workspaceId: string) => Promise<ShownWorktree>,
  onError: (environmentId: string, error: unknown) => void = () => undefined
): Promise<FocusedWorkspace | null> {
  // All at once, so offline servers cost one timeout rather than one each; the first match in
  // environment order still wins.
  const answers = await Promise.allSettled(
    environments.map((environment) => show(environment.id, workspaceId))
  )
  for (const [index, answer] of answers.entries()) {
    const environment = environments[index]
    if (answer.status === 'rejected') {
      onError(environment.id, answer.reason)
      continue
    }
    const worktree = answer.value
    const host = worktree?.hostId ?? 'local'
    if (worktree?.path?.startsWith('/') && host === 'local') {
      return { path: worktree.path, hostId: `runtime:${environment.id}` }
    }
  }
  return null
}

/**
 * A Remote-SSH folder URI. Each path segment is percent-encoded (spaces, `#`, `%`, `?`, non-ASCII)
 * and the slashes stay.
 */
export function remoteFolderUri(sshHost: string, path: string): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return `vscode-remote://ssh-remote+${sshHost}${encoded.startsWith('/') ? '' : '/'}${encoded}`
}

/**
 * The `code` arguments for a workspace. A remote one goes as `--folder-uri`: with
 * `--remote <authority> <path>`, VS Code cannot look at the remote path and guesses, so a folder
 * whose name has a dot (`app.feat-x`) opens as a missing file (`doResolveRemotePath` in VS Code's
 * windowsMainService.ts).
 */
export function codeArgs(path: string, sshHost: string | null): string[] {
  return sshHost ? ['--folder-uri', remoteFolderUri(sshHost, path)] : ['--', path]
}

export default function activate(orca: OrcaWorkerApi): void {
  const notify = async (title: string, body: string) => {
    try {
      const result = await orca.host.call('notifications.show', { title, body })
      if (!result.delivered) orca.log(`notification not delivered: ${body}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`notification failed: ${message}`)
    }
  }
  // Logs why the command stopped, so `orca plugin logs` shows it even when no banner appears.
  const stop = async (title: string, body: string) => {
    orca.log(`stopped: ${body}`)
    await notify(title, body)
  }

  orca.commands.register('openInVscode', async () => {
    try {
      const context = await orca.host.call('workspace.readContext', {})
      if (!context?.workspaceId) {
        await stop(TITLE, 'No workspace is focused.')
        return
      }
      // Read once per run, and only when a workspace on a paired server needs it.
      let environments: Promise<PairedEnvironment[]> | undefined
      const pairedEnvironments = (): Promise<PairedEnvironment[]> =>
        (environments ??= orcaJson(['environment', 'list']).then(
          (result) => result?.environments ?? [],
          (error: unknown) => {
            const message = error instanceof Error ? error.message : String(error)
            orca.log(`could not list paired Orca servers: ${message}`)
            return []
          }
        ))

      const { workspaces } = await orca.host.call('workspace.list', {})
      let workspace = resolveFocusedWorkspace(context.workspaceId, workspaces)
      const listed = workspaces.some((entry) => entry.id === context.workspaceId)
      if (!workspace && !listed) {
        const servers = await pairedEnvironments()
        workspace = await findOnPairedServers(
          context.workspaceId,
          servers,
          async (environmentId, id) =>
            (await orcaJson(['worktree', 'show', '--environment', environmentId, '--worktree', id]))
              ?.worktree,
          (environmentId, error) => {
            const message = error instanceof Error ? error.message : String(error)
            orca.log(`worktree show on paired Orca server ${environmentId} failed: ${message}`)
          }
        )
        if (!workspace) {
          orca.log(
            `focused workspace ${context.workspaceId} is not in workspace.list (${workspaces.length} rows), its id holds no path, and none of ${servers.length} paired Orca servers has it`
          )
        }
      } else if (!workspace) {
        orca.log(`focused workspace ${context.workspaceId} has no path in workspace.list`)
      }
      if (!workspace) {
        await stop(TITLE, 'Could not find the focused workspace.')
        return
      }

      const { hostId } = workspace
      let sshHost = ''
      if (hostId.startsWith('ssh:')) {
        sshHost = (await sshTargetName(hostId.slice('ssh:'.length))) ?? ''
        if (!sshHost) {
          await stop(TITLE, `Could not find the SSH target ${hostId}.`)
          return
        }
      } else if (hostId.startsWith('runtime:')) {
        const { settings } = await orca.host.call('settings.get', {})
        sshHost = String(settings.remoteSshHost ?? '').trim()
        if (!sshHost) {
          const servers = await pairedEnvironments()
          sshHost = remoteServerHost(hostId, servers) ?? ''
          orca.log(
            sshHost
              ? `using ${sshHost}, the address of the paired Orca server, as the SSH host`
              : `no single SSH host found among ${servers.length} paired Orca servers`
          )
        }
        if (!sshHost) {
          await stop(TITLE, 'Set "SSH host for Remote Orca Servers" in the plugin settings.')
          return
        }
      }

      const code = findCode()
      if (!code) {
        await stop(TITLE, 'The code CLI was not found.')
        return
      }
      orca.log(`opening ${workspace.path} on ${hostId}`)
      await run(code, codeArgs(workspace.path, sshHost || null))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`failed: ${message}`)
      await notify(`${TITLE} failed`, message)
    }
  })
}
