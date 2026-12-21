import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  codeArgs,
  environmentHost,
  findOnPairedServers,
  remoteFolderUri,
  remoteServerHost,
  resolveFocusedWorkspace
} from './worker.ts'

const listed = [
  { id: 'identity:wt2:local:1', path: '/Users/me/app', hostId: 'local' },
  { id: 'identity:wt2:ssh%3Assh-1-abc:2', path: '/home/me/app', hostId: 'ssh:ssh-1-abc' },
  { id: 'folder:3', path: '/Users/me/notes', hostId: null }
]

test('a listed workspace keeps its path and host', () => {
  assert.deepEqual(resolveFocusedWorkspace('identity:wt2:ssh%3Assh-1-abc:2', listed), {
    path: '/home/me/app',
    hostId: 'ssh:ssh-1-abc'
  })
})

test('a listed workspace without a host is local', () => {
  assert.deepEqual(resolveFocusedWorkspace('folder:3', listed), {
    path: '/Users/me/notes',
    hostId: 'local'
  })
})

test('a Remote Orca Server workspace missing from the list is found by its raw id', () => {
  const id = '6165a084-2cac-42cb-b620-82c237262e14::/home/kaito/ghq/github.com/kaito4681/app'
  assert.deepEqual(resolveFocusedWorkspace(id, listed), {
    path: '/home/kaito/ghq/github.com/kaito4681/app',
    hostId: 'runtime:'
  })
})

test("a folder workspace session's instance suffix is not part of the path", () => {
  const id = 'repo::/home/kaito/notes::workspace:6ac297b0-d0c0-4b35-b07a-a801f6118389'
  assert.deepEqual(resolveFocusedWorkspace(id, listed), {
    path: '/home/kaito/notes',
    hostId: 'runtime:'
  })
})

test('ids without a path are not guessed', () => {
  assert.equal(resolveFocusedWorkspace('identity:wt2:runtime%3Aenv:9', listed), null)
  assert.equal(resolveFocusedWorkspace('folder:missing', listed), null)
  assert.equal(resolveFocusedWorkspace('no-separator', listed), null)
  assert.equal(resolveFocusedWorkspace('repo::relative/path', listed), null)
})

const lab = {
  id: 'env-lab',
  name: 'Lab',
  preferredEndpointId: 'ws-env-lab',
  endpoints: [{ id: 'ws-env-lab', endpoint: 'ws://100.109.145.96:6768' }]
}

test('a paired server is reached at the host of its websocket endpoint', () => {
  assert.equal(environmentHost(lab), '100.109.145.96')
})

test('the preferred endpoint wins, and loopback and Relay endpoints are skipped', () => {
  assert.equal(
    environmentHost({
      id: 'e',
      preferredEndpointId: 'b',
      endpoints: [
        { id: 'a', endpoint: 'ws://10.0.87.59:6768' },
        { id: 'b', endpoint: 'ws://lab.example:6768' }
      ]
    }),
    'lab.example'
  )
  assert.equal(
    environmentHost({
      id: 'e',
      preferredEndpointId: 'tunnel',
      endpoints: [
        { id: 'tunnel', endpoint: 'ws://127.0.0.1:40123' },
        { id: 'relay', endpoint: 'orca-relay:redacted' }
      ]
    }),
    null
  )
})

test('the workspace host picks its own paired server', () => {
  const other = { id: 'env-other', endpoints: [{ endpoint: 'ws://10.1.2.3:6768' }] }
  assert.equal(remoteServerHost('runtime:env-lab', [other, lab]), '100.109.145.96')
  assert.equal(remoteServerHost('runtime:env-missing', [other, lab]), null)
})

test('an unknown server is used only when every paired server is the same machine', () => {
  assert.equal(remoteServerHost('runtime:', [lab]), '100.109.145.96')
  assert.equal(remoteServerHost('runtime:', [lab, { ...lab, id: 'env-lab-2' }]), '100.109.145.96')
  assert.equal(
    remoteServerHost('runtime:', [lab, { id: 'x', endpoints: [{ endpoint: 'ws://10.1.2.3:1' }] }]),
    null
  )
  assert.equal(remoteServerHost('runtime:', []), null)
})

test('IPv6 endpoint hosts are skipped', () => {
  assert.equal(
    environmentHost({ id: 'e', endpoints: [{ endpoint: 'ws://[fd7a:115c:a1e0::1]:6768' }] }),
    null
  )
  assert.equal(
    environmentHost({
      id: 'e',
      endpoints: [
        { endpoint: 'ws://[fd7a:115c:a1e0::1]:6768' },
        { endpoint: 'ws://100.109.145.96:6768' }
      ]
    }),
    '100.109.145.96'
  )
})

test('a folder workspace on a paired server is found by asking each server', async () => {
  const asked: string[] = []
  const found = await findOnPairedServers(
    'folder:76db9618-e217-4aba-9678-861bb0984ba1',
    [{ id: 'env-other' }, lab],
    async (environmentId, id) => {
      asked.push(`${environmentId} ${id}`)
      if (environmentId === 'env-other') throw new Error('selector_not_found')
      return { path: '/home/kaito/.orca/bots/pull-request-review', hostId: 'local' }
    }
  )
  assert.deepEqual(found, {
    path: '/home/kaito/.orca/bots/pull-request-review',
    hostId: 'runtime:env-lab'
  })
  assert.deepEqual(asked, [
    'env-other folder:76db9618-e217-4aba-9678-861bb0984ba1',
    'env-lab folder:76db9618-e217-4aba-9678-861bb0984ba1'
  ])
})

test("a paired server's workspace on its own SSH target or without a path is not used", async () => {
  assert.equal(
    await findOnPairedServers('folder:1', [lab], async () => ({ path: '/srv/a', hostId: 'ssh:ssh-1' })),
    null
  )
  assert.equal(await findOnPairedServers('folder:1', [lab], async () => ({ hostId: 'local' })), null)
  assert.equal(await findOnPairedServers('folder:1', [lab], async () => null), null)
  assert.equal(await findOnPairedServers('folder:1', [], async () => ({ path: '/a' })), null)
})

test('paired servers are asked at once, failures are reported, and environment order wins', async () => {
  const started: string[] = []
  const errors: string[] = []
  const servers = [{ id: 'slow' }, { id: 'down' }, { id: 'fast' }]
  const found = await findOnPairedServers(
    'folder:1',
    servers,
    async (environmentId) => {
      started.push(environmentId)
      if (environmentId === 'down') throw new Error('timed out')
      await new Promise((resolve) => setTimeout(resolve, environmentId === 'slow' ? 50 : 0))
      return { path: `/srv/${environmentId}`, hostId: 'local' }
    },
    (environmentId, error) => errors.push(`${environmentId}: ${(error as Error).message}`)
  )
  assert.deepEqual(started, ['slow', 'down', 'fast'])
  assert.deepEqual(found, { path: '/srv/slow', hostId: 'runtime:slow' })
  assert.deepEqual(errors, [])
  const missing = await findOnPairedServers(
    'folder:1',
    [{ id: 'down' }],
    async () => {
      throw new Error('timed out')
    },
    (environmentId, error) => errors.push(`${environmentId}: ${(error as Error).message}`)
  )
  assert.equal(missing, null)
  assert.deepEqual(errors, ['down: timed out'])
})

test('a remote folder whose name has a dot opens by folder URI', () => {
  assert.deepEqual(
    codeArgs('/home/kaito/ghq/github.com/kaito4681/haselab-server-config.feat-update-all', '100.109.145.96'),
    [
      '--folder-uri',
      'vscode-remote://ssh-remote+100.109.145.96/home/kaito/ghq/github.com/kaito4681/haselab-server-config.feat-update-all'
    ]
  )
})

test('remote folder URIs encode spaces, non-ASCII, #, % and ? but keep slashes', () => {
  assert.equal(
    remoteFolderUri('lab', '/home/kaito/就活/my notes #1 100%?'),
    'vscode-remote://ssh-remote+lab/home/kaito/%E5%B0%B1%E6%B4%BB/my%20notes%20%231%20100%25%3F'
  )
  // The path comes back unchanged when the URI is read.
  assert.equal(
    decodeURIComponent(new URL(remoteFolderUri('lab', '/srv/a b/就活#x')).pathname),
    '/srv/a b/就活#x'
  )
})

test('local workspaces still open by path', () => {
  assert.deepEqual(codeArgs('/Users/kaito/app.v2', null), ['--', '/Users/kaito/app.v2'])
})
