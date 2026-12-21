import assert from 'node:assert/strict'
import { test } from 'node:test'
import { environmentHost, remoteServerHost, resolveFocusedWorkspace } from './worker.ts'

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
