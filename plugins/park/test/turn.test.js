import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialTurn, onTurnComplete, onTurnStart } from '../src/core/turn.js'

test('una sesión nueva arranca libre y con lastTurnNormal', () => {
  assert.deepEqual(initialTurn(), { busy: false, lastTurnNormal: true })
})

test('turn.start ocupa la sesión y baja lastTurnNormal', () => {
  assert.deepEqual(onTurnStart(initialTurn()), { busy: true, lastTurnNormal: false })
})

test('turn.complete con answer libera la sesión y deja el turno normal', () => {
  const s = onTurnComplete(onTurnStart(initialTurn()), 'answer')
  assert.deepEqual(s, { busy: false, lastTurnNormal: true })
})

test('un turno que no terminó en respuesta (Esc, error, rechazo) deja lastTurnNormal falso hasta el siguiente normal', () => {
  for (const reason of ['aborted', 'error', 'refusal']) {
    let s = onTurnComplete(onTurnStart(initialTurn()), reason)
    assert.deepEqual(s, { busy: false, lastTurnNormal: false }, reason)
    s = onTurnStart(s)
    assert.equal(s.lastTurnNormal, false)
    assert.deepEqual(onTurnComplete(s, 'answer'), { busy: false, lastTurnNormal: true })
  }
})
