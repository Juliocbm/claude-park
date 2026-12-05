import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MESSAGES, resolveLanguage, t } from '../src/core/i18n.js'

/** Claves de la tabla de la Task 5 con sus parámetros. */
const TABLE = {
  'cmd.description': [],
  'cmd.help': [],
  added: ['n'],
  addedAmbiguous: ['n'],
  edited: ['n'],
  removed: ['n'],
  moved: ['n'],
  notFound: ['n'],
  badUsage: ['usage'],
  listEmpty: [],
  listHeader: ['count'],
  listRow: ['n', 'text', 'status'],
  listShown: ['count'],
  'status.pending': [],
  'status.waiting': ['session', 'reason'],
  'status.inBox': ['session'],
  'reason.turn': [],
  'reason.background': [],
  'ask.whichItem': [],
  'ask.where': ['n'],
  'ask.related': ['session'],
  'ask.thisSession': [],
  'ask.otherOpen': [],
  'ask.newSession': [],
  'ask.whichSession': [],
  'ask.confirmSession': ['n', 'session'],
  'ask.yes': [],
  'ask.cancel': [],
  queued: ['n'],
  copiedForNew: ['n'],
  copyFailed: ['n', 'reason'],
  nothingToRun: [],
  sessionNotFound: ['n'],
  nowSet: ['n'],
  cancelled: ['n'],
  'toast.inBox': ['n'],
  'toast.sent': ['n'],
  'toast.boxBusy': ['n'],
  'toast.notDelivered': ['n', 'reason'],
  'toast.notSaved': ['n', 'reason'],
  statusLine: ['count', 'waiting'],
}

const params = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test('en y es tienen las mismas claves y todas las de la tabla', () => {
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), Object.keys(MESSAGES.es).sort())
  for (const key of Object.keys(TABLE)) {
    assert.ok(key in MESSAGES.en, `falta en en: ${key}`)
    assert.ok(key in MESSAGES.es, `falta en es: ${key}`)
  }
})

test('cada clave declara los mismos {parámetros} en en y en es', () => {
  for (const [key, expected] of Object.entries(TABLE)) {
    assert.deepEqual(params(MESSAGES.en[key]), [...expected].sort(), `en ${key}`)
    assert.deepEqual(params(MESSAGES.es[key]), [...expected].sort(), `es ${key}`)
  }
})

test('resolveLanguage', () => {
  assert.equal(resolveLanguage('auto', [undefined, 'es-MX']), 'es')
  assert.equal(resolveLanguage('auto', ['fr']), 'en')
  assert.equal(resolveLanguage('es', ['en']), 'es')
  assert.equal(resolveLanguage('en', ['es']), 'en')
  assert.equal(resolveLanguage('auto', ['Spanish']), 'es')
  assert.equal(resolveLanguage('auto', ['Español']), 'es')
  assert.equal(resolveLanguage('auto', ['EN-us']), 'en')
  assert.equal(resolveLanguage('auto', ['English', 'es']), 'en')
  assert.equal(resolveLanguage('auto', ['fr', 'es']), 'es')
  assert.equal(resolveLanguage('auto', []), 'en')
})

test('t sustituye parámetros y devuelve la clave si no existe', () => {
  assert.ok(t('es', 'added', { n: 3 }).includes('3'))
  assert.ok(t('en', 'added', { n: 3 }).includes('3'))
  assert.equal(t('en', 'nope'), 'nope')
  assert.equal(t('es', 'listRow', { n: 1, text: 'a', status: '' }).includes('{'), false)
})
