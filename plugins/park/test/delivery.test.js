import test from 'node:test'
import assert from 'node:assert/strict'
import { boxTookText, firstLine, pickDelivery, matchesParked } from '../src/core/delivery.js'

/** Arma un elemento a mano con los campos de Item. */
function item(id, overrides = {}) {
  return {
    id,
    text: 'texto',
    created: 1,
    edited: null,
    related: null,
    status: 'pending',
    target: null,
    now: false,
    sentAt: null,
    sentSession: null,
    ...overrides,
  }
}
const waiting = (id, target, overrides = {}) => item(id, { status: 'waiting', target, ...overrides })
const ctx = (overrides = {}) => ({ busy: false, background: 0, lastTurnNormal: true, ...overrides })

test('con trabajo en segundo plano no entrega, salvo si el elemento es now', () => {
  const items = [waiting('a', 's1')]
  assert.equal(pickDelivery(items, 's1', ctx({ background: 1 })), null)
  const now = [waiting('a', 's1', { now: true })]
  assert.equal(pickDelivery(now, 's1', ctx({ background: 1 })), now[0])
})

test('con busy o lastTurnNormal en false no entrega', () => {
  const items = [waiting('a', 's1', { now: true })]
  assert.equal(pickDelivery(items, 's1', ctx({ busy: true })), null)
  assert.equal(pickDelivery(items, 's1', ctx({ lastTurnNormal: false })), null)
})

test('con un in-box ya en la sesión no entrega aunque haya otro waiting', () => {
  const items = [item('a', { status: 'in-box', target: 's1' }), waiting('b', 's1')]
  assert.equal(pickDelivery(items, 's1', ctx()), null)
})

test('con dos waiting para la sesión devuelve el primero de la pila', () => {
  const items = [waiting('a', 's1'), waiting('b', 's1')]
  assert.equal(pickDelivery(items, 's1', ctx()), items[0])
})

test('ignora waiting de otra sesión', () => {
  const items = [waiting('a', 's2'), waiting('b', 's1')]
  assert.equal(pickDelivery(items, 's1', ctx()), items[1])
})

test('matchesParked: la primera línea contenida en el texto enviado cuenta como enviado', () => {
  assert.equal(matchesParked('revisar logs\nde Stripe', 'por favor revisar logs ahora'), true)
  assert.equal(matchesParked('revisar logs', 'otra cosa'), false)
})

test('matchesParked: usa la primera línea no vacía, sin espacios de los extremos', () => {
  assert.equal(matchesParked('\n   \n  revisar logs  \nresto', 'hay que revisar logs'), true)
  assert.equal(matchesParked('   \n\n', 'cualquier cosa'), false)
})

test('matchesParked: la comparación distingue mayúsculas', () => {
  assert.equal(matchesParked('Revisar logs', 'revisar logs'), false)
})

test('firstLine: la primera línea no vacía, sin espacios de los extremos; vacía si no hay', () => {
  assert.equal(firstLine('\n  \n  revisar logs  \nsegunda'), 'revisar logs')
  assert.equal(firstLine('una\r\ndos'), 'una')
  assert.equal(firstLine(' \n\t\n'), '')
  assert.equal(firstLine(''), '')
})

test('D2: boxTookText: la caja tomó el texto, o no se sabe porque la app no contestó (unanswered); otro rechazo, no', () => {
  assert.equal(boxTookText({ isFilled: true }), true)
  assert.equal(boxTookText({ isFilled: false, refusal: 'unanswered' }), true)
  for (const refusal of ['dialog', 'no_composer', undefined]) assert.equal(boxTookText({ isFilled: false, refusal }), false, String(refusal))
})
