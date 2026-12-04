import test from 'node:test'
import assert from 'node:assert/strict'
import { BEAT_MS, STALE_MS, isAlive, openSessions, accountLabel } from '../src/core/sessions.js'

const rec = (id, beat) => ({ v: 1, id, slug: 's', root: 'r', name: id, account: 'default', surface: 'cli', state: 'idle', beat })

test('constantes', () => {
  assert.equal(BEAT_MS, 5000)
  assert.equal(STALE_MS, 30000)
})

test('isAlive en el borde exacto', () => {
  const now = 100000
  assert.equal(isAlive(rec('a', now - 30000), now), true)
  assert.equal(isAlive(rec('a', now - 30001), now), false)
})

test('openSessions: solo las vivas, la de latido más reciente primero', () => {
  const now = 100000
  const out = openSessions([rec('old', now - 40000), rec('b', now - 10000), rec('c', now - 1000)], now)
  assert.deepEqual(out.map((r) => r.id), ['c', 'b'])
})

test('accountLabel', () => {
  assert.equal(accountLabel('C:/Users/x/.claude-cuenta3'), '.claude-cuenta3')
  assert.equal(accountLabel('C:\\Users\\x\\.claude\\'), '.claude')
  assert.equal(accountLabel(undefined), 'default')
  assert.equal(accountLabel(''), 'default')
})
