import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialTurn, onStop, onTurnComplete, onTurnStart } from '../src/core/turn.js'

test('una sesión nueva arranca libre y con lastTurnNormal', () => {
  assert.deepEqual(initialTurn(), { busy: false, background: 0, lastTurnNormal: true })
})

test('turn.start ocupa la sesión y baja lastTurnNormal', () => {
  assert.deepEqual(onTurnStart(initialTurn()), { busy: true, background: 0, lastTurnNormal: false })
})

test('turn.complete antes del Stop: lastTurnNormal sigue falso hasta el Stop, que trae su background', () => {
  let s = onTurnStart(initialTurn())
  s = onTurnComplete(s, 'answer')
  assert.deepEqual(s, { busy: false, background: 0, lastTurnNormal: false })
  s = onStop(s, 2)
  assert.deepEqual(s, { busy: false, background: 2, lastTurnNormal: true })
})

test('Stop antes de turn.complete: queda normal con el background del Stop', () => {
  let s = onTurnStart(initialTurn())
  s = onStop(s, 1)
  assert.deepEqual(s, { busy: true, background: 1, lastTurnNormal: true })
  s = onTurnComplete(s, 'answer')
  assert.deepEqual(s, { busy: false, background: 1, lastTurnNormal: true })
})

test('un turno que no terminó en respuesta deja lastTurnNormal falso, y turn.complete nunca lo sube', () => {
  let s = onTurnStart(initialTurn())
  s = onStop(s, 0)
  s = onTurnComplete(s, 'aborted')
  assert.equal(s.lastTurnNormal, false)
  assert.equal(onTurnComplete({ ...s, lastTurnNormal: false }, 'answer').lastTurnNormal, false)
})
