import test from 'node:test'
import assert from 'node:assert/strict'
import { TITLE_MAX, titlesFromTranscript } from '../src/core/title.js'

// Las filas tal como las escribe Claude Code en el registro de la conversación
const CUSTOM = '{"type":"custom-title","customTitle":"bloque/timbrado — épico de timbrado SW","sessionId":"b735e4b8-a705-4b18-a69f-978fdd1aa82d"}'
const AI = '{"type":"ai-title","aiTitle":"Backlog de prompts pendientes","sessionId":"c907b968-431a-40d3-a4e3-a41abf6b50c0"}'
const custom = (title) => JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: 's' })
const ai = (title) => JSON.stringify({ type: 'ai-title', aiTitle: title, sessionId: 's' })

test('lee el título que puso el dueño (custom-title) y el automático (ai-title) de sus filas reales', () => {
  assert.deepEqual(titlesFromTranscript(CUSTOM + '\n'), { custom: 'bloque/timbrado — épico de timbrado SW', ai: null })
  assert.deepEqual(titlesFromTranscript(AI + '\n'), { custom: null, ai: 'Backlog de prompts pendientes' })
})

test('de cada clase gana la última fila', () => {
  const text = [ai('A'), custom('X'), '{"type":"user","message":{"content":"hola"}}', ai('B'), custom('Y'), ai('C')].join('\n') + '\n'
  assert.deepEqual(titlesFromTranscript(text), { custom: 'Y', ai: 'C' })
})

test('tolera una primera línea a medias, líneas rotas, vacías, con CRLF y una última sin terminar', () => {
  const text = [
    '\uFFFDion":"x","customTitle":"cortada"}',
    ai('Entera') + '\r',
    '{no es json',
    '',
    'null',
    '[1,2]',
    '"texto"',
    '["-title"]',
    '"ai-title"',
    '{"type":"custom-title","customTitle":"sin cerrar'
  ].join('\n')
  assert.deepEqual(titlesFromTranscript(text), { custom: null, ai: 'Entera' })
})

test('sin filas de título no hay título; un texto que solo menciona una fila de título dentro de otra no cuenta', () => {
  assert.deepEqual(titlesFromTranscript(''), { custom: null, ai: null })
  const quoted = JSON.stringify({ type: 'user', message: { content: CUSTOM } })
  assert.deepEqual(titlesFromTranscript(quoted + '\n' + JSON.stringify({ type: 'assistant', aiTitle: 'no' }) + '\n'), { custom: null, ai: null })
})

test('un título que no es texto o queda vacío se salta y deja el anterior', () => {
  const text = [custom('Bueno'), ai('Auto'), '{"type":"custom-title","customTitle":5}', custom('  \n\t '), '{"type":"ai-title"}'].join('\n')
  assert.deepEqual(titlesFromTranscript(text), { custom: 'Bueno', ai: 'Auto' })
})

test(`junta los espacios y corta el título a ${TITLE_MAX} caracteres (no unidades de código)`, () => {
  assert.equal(TITLE_MAX, 60)
  assert.deepEqual(titlesFromTranscript(custom('  dos\n líneas \t y  espacios ')), { custom: 'dos líneas y espacios', ai: null })
  const long = '😀'.repeat(70)
  assert.equal(titlesFromTranscript(ai(long)).ai, '😀'.repeat(TITLE_MAX))
  // un corte que deja un espacio al final no lo conserva
  assert.equal(titlesFromTranscript(ai(`${'a'.repeat(TITLE_MAX - 1)} bcd`)).ai, 'a'.repeat(TITLE_MAX - 1))
})
