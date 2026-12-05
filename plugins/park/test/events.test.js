import test from 'node:test'
import assert from 'node:assert/strict'
import { isEvent, parseLog, formatEvent, reduce } from '../src/core/events.js'

/** Arma un evento a mano. */
function ev(w, n, at, type, id, data = {}) {
  return { v: 1, w, n, at, type, id, ...data }
}
const add = (w, n, at, text = 't') => ev(w, n, at, 'add', `${w}:${n}`, { text })
const alive = () => true
const ids = (list) => list.map((i) => i.id)

test('add crea en pending, al final', () => {
  const { items, sent } = reduce([add('a', 1, 1, 'uno'), add('a', 2, 2, 'dos')], alive)
  assert.deepEqual(ids(items), ['a:1', 'a:2'])
  assert.equal(items[0].status, 'pending')
  assert.equal(items[0].text, 'uno')
  assert.equal(items[0].created, 1)
  assert.equal(items[0].edited, null)
  assert.equal(items[0].target, null)
  assert.equal(items[0].now, false)
  assert.deepEqual(sent, [])
})

test('add guarda related', () => {
  const related = { session: 's1', name: 'x', account: 'y' }
  const { items } = reduce([ev('a', 1, 1, 'add', 'a:1', { text: 't', related })], alive)
  assert.deepEqual(items[0].related, related)
})

test('move cambia el orden; hacia un id inexistente va al final', () => {
  const base = [add('a', 1, 1), add('a', 2, 2), add('a', 3, 3)]
  let r = reduce([...base, ev('a', 4, 4, 'move', 'a:3', { before: 'a:1' })], alive)
  assert.deepEqual(ids(r.items), ['a:3', 'a:1', 'a:2'])
  r = reduce([...base, ev('a', 4, 4, 'move', 'a:1', { before: 'nope' })], alive)
  assert.deepEqual(ids(r.items), ['a:2', 'a:3', 'a:1'])
  r = reduce([...base, ev('a', 4, 4, 'move', 'a:1', { before: null })], alive)
  assert.deepEqual(ids(r.items), ['a:2', 'a:3', 'a:1'])
})

test('edit reescribe y fija edited; remove quita; eventos sobre quitados se ignoran', () => {
  const r = reduce(
    [
      add('a', 1, 1, 'viejo'),
      add('a', 2, 2),
      ev('a', 3, 5, 'edit', 'a:1', { text: 'nuevo' }),
      ev('a', 4, 6, 'remove', 'a:2'),
      ev('a', 5, 7, 'edit', 'a:2', { text: 'zombi' }),
      ev('a', 6, 8, 'run', 'a:2', { target: 's' }),
      ev('a', 7, 9, 'edit', 'inexistente', { text: 'x' }),
    ],
    alive,
  )
  assert.deepEqual(ids(r.items), ['a:1'])
  assert.equal(r.items[0].text, 'nuevo')
  assert.equal(r.items[0].edited, 5)
})

test('run -> in-box -> sent: estados en orden y sent sale de items', () => {
  const a = add('a', 1, 1)
  const run = ev('a', 2, 2, 'run', 'a:1', { target: 's1' })
  const inBox = ev('s1', 1, 3, 'in-box', 'a:1', { session: 's1' })
  const sent = ev('s1', 2, 4, 'sent', 'a:1', { session: 's1', text: 'enviado' })
  let r = reduce([a, run], alive)
  assert.equal(r.items[0].status, 'waiting')
  assert.equal(r.items[0].target, 's1')
  assert.equal(r.items[0].now, false)
  r = reduce([a, run, inBox], alive)
  assert.equal(r.items[0].status, 'in-box')
  r = reduce([a, run, inBox, sent], alive)
  assert.deepEqual(r.items, [])
  assert.equal(r.sent.length, 1)
  assert.equal(r.sent[0].status, 'sent')
  assert.equal(r.sent[0].sentAt, 4)
  assert.equal(r.sent[0].sentSession, 's1')
  assert.equal(r.sent[0].text, 'enviado')
})

test('run de nuevo sobre waiting cambia el destino y apaga now; now solo sobre waiting', () => {
  const base = [add('a', 1, 1), ev('a', 2, 2, 'now', 'a:1')]
  assert.equal(reduce(base, alive).items[0].now, false)
  const run1 = ev('a', 3, 3, 'run', 'a:1', { target: 's1' })
  const now = ev('a', 4, 4, 'now', 'a:1')
  let r = reduce([...base, run1, now], alive)
  assert.equal(r.items[0].now, true)
  r = reduce([...base, run1, now, ev('a', 5, 5, 'run', 'a:1', { target: 's2' })], alive)
  assert.equal(r.items[0].target, 's2')
  assert.equal(r.items[0].now, false)
})

test('un in-box hacia otra sesion distinta del target se ignora', () => {
  const r = reduce(
    [add('a', 1, 1), ev('a', 2, 2, 'run', 'a:1', { target: 's1' }), ev('s2', 1, 3, 'in-box', 'a:1', { session: 's2' })],
    alive,
  )
  assert.equal(r.items[0].status, 'waiting')
})

test('cancel sobre in-box vuelve a pending y conserva la posicion', () => {
  const r = reduce(
    [
      add('a', 1, 1),
      add('a', 2, 2),
      ev('a', 3, 3, 'run', 'a:1', { target: 's1' }),
      ev('s1', 1, 4, 'in-box', 'a:1', { session: 's1' }),
      ev('a', 4, 5, 'cancel', 'a:1'),
    ],
    alive,
  )
  assert.deepEqual(ids(r.items), ['a:1', 'a:2'])
  assert.equal(r.items[0].status, 'pending')
  assert.equal(r.items[0].target, null)
})

test('back sobre sent lo devuelve a items, al final; run sobre sent se ignora', () => {
  const sentEvents = [
    add('a', 1, 1),
    add('a', 2, 2),
    ev('a', 3, 3, 'run', 'a:1', { target: 's1' }),
    ev('s1', 1, 4, 'sent', 'a:1', { session: 's1', text: 'x' }),
  ]
  let r = reduce([...sentEvents, ev('a', 4, 5, 'run', 'a:1', { target: 's2' })], alive)
  assert.equal(r.sent.length, 1)
  r = reduce([...sentEvents, ev('a', 4, 5, 'back', 'a:1')], alive)
  assert.deepEqual(ids(r.items), ['a:2', 'a:1'])
  assert.equal(r.items[1].status, 'pending')
  assert.deepEqual(r.sent, [])
  assert.equal(r.items[1].sentAt, null)
})

test('sent: el mas reciente primero', () => {
  const r = reduce(
    [
      add('a', 1, 1),
      add('a', 2, 2),
      ev('a', 3, 3, 'run', 'a:1', { target: 's' }),
      ev('a', 4, 4, 'run', 'a:2', { target: 's' }),
      ev('s', 1, 10, 'sent', 'a:2', { session: 's', text: 'dos' }),
      ev('s', 2, 20, 'sent', 'a:1', { session: 's', text: 'uno' }),
    ],
    alive,
  )
  assert.deepEqual(ids(r.sent), ['a:1', 'a:2'])
})

test('destino muerto: waiting e in-box salen como pending sin target', () => {
  const waiting = [add('a', 1, 1), ev('a', 2, 2, 'run', 'a:1', { target: 's1' })]
  let r = reduce(waiting, () => false)
  assert.equal(r.items[0].status, 'pending')
  assert.equal(r.items[0].target, null)
  r = reduce([...waiting, ev('s1', 1, 3, 'in-box', 'a:1', { session: 's1' })], () => false)
  assert.equal(r.items[0].status, 'pending')
  assert.equal(r.items[0].target, null)
  r = reduce(waiting, (s) => s === 's1')
  assert.equal(r.items[0].status, 'waiting')
})

test('el orden depende de at, no de la llegada', () => {
  const events = [
    add('a', 1, 10),
    add('b', 1, 11),
    ev('a', 2, 12, 'edit', 'a:1', { text: 'A' }),
    ev('b', 2, 12, 'edit', 'a:1', { text: 'B' }),
    ev('b', 3, 13, 'move', 'a:1', { before: null }),
    add('a', 3, 14),
  ]
  const expected = reduce(events, alive)
  const shuffles = [[...events].reverse(), [events[3], events[0], events[5], events[2], events[4], events[1]]]
  for (const shuffled of shuffles) {
    assert.deepEqual(reduce(shuffled, alive), expected)
  }
  assert.equal(expected.items.find((i) => i.id === 'a:1').text, 'B')
})

test('reduce no muta la entrada', () => {
  const events = [add('a', 2, 2), add('a', 1, 1)]
  const copy = JSON.stringify(events)
  reduce(events, alive)
  assert.equal(JSON.stringify(events), copy)
})

test('formatEvent -> parseLog conserva texto con saltos, comillas, emoji y 10000 caracteres', () => {
  const text = 'linea1\nlinea2 "comillas" \\ \u{1F600} ' + 'x'.repeat(10000)
  const e = add('a', 1, 1, text)
  const line = formatEvent(e)
  assert.ok(line.endsWith('\n'))
  assert.equal(line.indexOf('\n'), line.length - 1)
  const [back] = parseLog(line)
  assert.deepEqual(back, e)
  assert.equal(back.text, text)
})

test('parseLog salta lineas vacias o rotas sin lanzar', () => {
  const a = add('a', 1, 1)
  const b = add('a', 2, 2)
  const text = `${JSON.stringify(a)}\n{rota\n\n${JSON.stringify(b)}\n`
  assert.deepEqual(parseLog(text), [a, b])
  assert.deepEqual(parseLog(''), [])
  assert.deepEqual(parseLog('[1,2]\nnull\n"x"\n'), [])
})

test('D1: isEvent exige type, id y w de texto, at finito y n entero; text de texto en add, edit y sent; target de texto en run', () => {
  assert.equal(isEvent(add('a', 1, 1)), true)
  assert.equal(isEvent(ev('a', 1, 1, 'run', 'a:0', { target: 's1' })), true)
  assert.equal(isEvent(ev('a', 1, 1, 'remove', 'a:0')), true)
  const bad = [
    null, 'texto', 42, [],
    { ...add('a', 1, 1), type: 7 }, { ...add('a', 1, 1), id: null }, { ...add('a', 1, 1), w: undefined },
    { ...add('a', 1, 1), at: '1' }, { ...add('a', 1, 1), at: Number.NaN }, { ...add('a', 1, 1), at: Number.POSITIVE_INFINITY },
    { ...add('a', 1, 1), n: 1.5 }, { ...add('a', 1, 1), n: '1' },
    ev('a', 1, 1, 'add', 'a:1'), ev('a', 1, 1, 'add', 'a:1', { text: 5 }),
    ev('a', 1, 1, 'edit', 'a:0'), ev('a', 1, 1, 'sent', 'a:0', { session: 's1' }),
    ev('a', 1, 1, 'run', 'a:0'), ev('a', 1, 1, 'run', 'a:0', { target: null }),
  ]
  for (const e of bad) assert.equal(isEvent(e), false, JSON.stringify(e))
})

test('D1: reduce salta los eventos con forma rota que llegan como JSON válido', () => {
  const lines = [
    JSON.stringify(add('a', 0, 1, 'uno')),
    // un add sin texto, un add con at de texto, un edit sin texto, un run sin destino y uno con n no entero
    JSON.stringify(ev('a', 1, 2, 'add', 'a:1')),
    JSON.stringify({ ...add('a', 2, 3, 'tres'), at: '3' }),
    JSON.stringify(ev('a', 3, 4, 'edit', 'a:0')),
    JSON.stringify(ev('a', 4, 5, 'run', 'a:0')),
    JSON.stringify({ ...ev('a', 5, 6, 'remove', 'a:0'), n: 5.5 }),
    // y un sent sin texto sobre un elemento en espera
    JSON.stringify(add('a', 6, 7, 'siete')),
    JSON.stringify(ev('a', 7, 8, 'run', 'a:6', { target: 's1' })),
    JSON.stringify(ev('a', 8, 9, 'sent', 'a:6', { session: 's1' })),
  ].join('\n')
  const { items, sent } = reduce(parseLog(lines), alive)
  assert.deepEqual(items.map((i) => [i.id, i.text, i.status, i.target]), [['a:0', 'uno', 'pending', null], ['a:6', 'siete', 'waiting', 's1']])
  assert.deepEqual(sent, [])
})
