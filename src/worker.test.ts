import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveFocusedWorkspace } from './worker.ts'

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
