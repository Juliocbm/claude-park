// Pruebas del mod contra el motor: `claude plugin test ./plugins/park`
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { MESSAGES, t } from '../src/core/i18n.js'

// `claude plugin test` 2.1.332 lee `\\` de un literal de este archivo como `\`: las rutas con
// barra invertida se escriben con String.raw y una sola barra, y nunca con `\\`.
const BACKSLASH = String.fromCharCode(92)
const HOME = String.raw`C:\Users\tester`
const ROOT = String.raw`C:\Proyectos\Demo`
// En Windows la raíz va en minúsculas y la base con `/` (R1, R2)
const WS = 'C:/Users/tester/.park/ws/c-proyectos-demo'
const LOG = `${WS}/log/s-s1.jsonl`

type Lang = 'en' | 'es'

/**
 * Todo lo que hay debajo del mod, contestado desde memoria: la sesión, el reloj,
 * las variables de entorno, los ajustes, los archivos, el registro de comandos y
 * las líneas de `ui.log`.
 */
function world (on: On, env: Record<string, string> = {}, store: Record<string, unknown> | 'fails' = {}) {
  const clock = mock.clock(on, { now: 1_000 })
  mock.env(on, { USERPROFILE: HOME, ...env })
  if (store === 'fails') {
    on('store.get', () => ({ deny: 'store down' }))
    on('store.set', () => ({ deny: 'store down' }))
  } else {
    mock.store(on, store)
  }
  const files = new Map<string, string>()
  const logs: string[] = []
  const commands: { name: string; description: string; argumentHint?: string; immediate?: true }[] = []
  const settings: Record<string, unknown> = {}
  // Lo que cambia entre pruebas: el id de la sesión (cambia con /clear), la raíz, su conversación y la superficie
  const session = { id: 's1', root: ROOT, surface: 'terminal' as string | null, messages: [] as { role: 'user' | 'assistant'; text: string; toolUses: [] }[] }

  // El motor entrega a los hooks de fs la ruta ya resuelta, con `\` en Windows
  const key = (path: string) => path.split(BACKSLASH).join('/')
  const isDir = (path: string) => [...files.keys()].some(file => file.startsWith(`${path}/`))

  on('session.id', () => ({ value: session.id }))
  on('session.root', () => ({ value: session.root }))
  on('session.surface', () => ({ value: session.surface as never }))
  on('session.messages', () => ({ value: session.messages }))
  on('prompt.submit', ($, e) => ({ text: e.text }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('classic.Stop', ($, e) => ({}))
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'windows' as const } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('settings.read', () => ({ value: settings }))
  on('command.register', ($, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('command.run', () => ({ text: 'no plugin answered' }))
  on('ui.log', ($, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  on('fs.exists', ($, e) => ({ value: files.has(key(e.path)) || isDir(key(e.path)) }))
  on('fs.read', ($, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: `ENOENT: ${e.path}` } : { value: text }
  })
  on('fs.write', ($, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  on('fs.list', ($, e) => {
    const prefix = `${key(e.path)}/`
    const names = new Set<string>()
    for (const file of files.keys()) if (file.startsWith(prefix)) names.add(file.slice(prefix.length).split('/')[0] ?? '')
    if (names.size === 0) return { deny: `ENOENT: ${e.path}` }
    return { value: [...names].map(name => ({ name, kind: 'file' as const, size: 0, mtimeMs: 0, isLink: false })) }
  })

  const events = () => (files.get(LOG) ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line))
  const record = (id = 's1') => JSON.parse(files.get(`${WS}/sessions/${id}.json`) ?? 'null')
  return { clock, files, logs, commands, settings, session, events, record }
}

const start = ($: Engine) => $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
const park = ($: Engine, args: string) => $.command.run({
  command: 'park',
  args,
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 100 }
})
/** Una fila de la lista como la escribe el mod (sin el espacio que deja un estado vacío). */
const row = (lang: Lang, n: number, text: string, status = '') => t(lang, 'listRow', { n, text, status }).trimEnd()
/** Las filas de la última lista: lo que se registró después de su encabezado. */
const lastRows = (logs: string[]) => logs.slice(logs.findLastIndex(line => /^Parked \(\d+\)$/.test(line)) + 1)

test('registra /park inmediato al arrancar, con la descripción en el idioma elegido', { options: { language: 'es' } }, async ($, on) => {
  const w = world(on)
  await start($)
  expect(w.commands).toEqual([expect.objectContaining({
    name: 'park',
    description: MESSAGES.es['cmd.description'],
    immediate: true,
    argumentHint: expect.any(String)
  })])
})

test('/park revisar logs escribe un add en el registro de la sesión y la respuesta no lleva el texto', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  const answer = await park($, 'revisar logs')
  expect(w.events()).toEqual([expect.objectContaining({
    type: 'add',
    id: 's-s1:0',
    w: 's-s1',
    at: 1_000,
    text: 'revisar logs',
    related: { session: 's1', name: '', account: 'default' }
  })])
  expect(answer.text).toBe(t('en', 'added', { n: 1 }))
  expect(answer.text).not.toContain('revisar')
  expect(JSON.parse(w.files.get(`${WS}/workspace.json`) ?? '{}')).toEqual({ root: 'c:/proyectos/demo' })
})

test('un texto que podría ser subcomando se aparca y avisa que se puede usar --', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  const answer = await park($, 'run the tests')
  expect(w.events().map(e => e.text)).toEqual(['run the tests'])
  expect(answer.text).toBe(t('en', 'addedAmbiguous', { n: 1 }))
})

test('/park list manda las filas a ui.log y la respuesta no las lleva', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'revisar logs')
  const answer = await park($, 'list')
  expect(w.logs).toEqual([t('en', 'listHeader', { count: 1 }), row('en', 1, 'revisar logs')])
  expect(answer.text).toBe(t('en', 'listShown', { count: 1 }))
  expect(answer.text).not.toContain('revisar')
})

test('/park list con la pila vacía lo dice en ui.log', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  const answer = await park($, 'list')
  expect(w.logs).toEqual([t('en', 'listEmpty')])
  expect(answer.text).toBe(t('en', 'listShown', { count: 0 }))
})

test('la lista dice a qué sesión espera un elemento, por qué, y en qué caja está', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const ext = (n: number, at: number, data: object) => JSON.stringify({ v: 1, w: 'x-ext', n, at, ...data })
  w.files.set(`${WS}/log/x-ext.jsonl`, [
    ext(0, 100, { type: 'add', id: 'x-ext:0', text: 'idea uno' }),
    ext(1, 200, { type: 'add', id: 'x-ext:1', text: 'idea dos' }),
    ext(2, 300, { type: 'run', id: 'x-ext:0', target: 's2' }),
    ext(3, 400, { type: 'run', id: 'x-ext:1', target: 's2' }),
    ext(4, 500, { type: 'in-box', id: 'x-ext:1', session: 's2' })
  ].join('\n') + '\n')
  w.files.set(`${WS}/sessions/s2.json`, JSON.stringify({
    v: 1, id: 's2', slug: 'c-proyectos-demo', root: 'c:/proyectos/demo', name: 'Bloque Cobros',
    account: 'default', surface: 'vscode', state: 'background', beat: 1_000
  }))
  await start($)
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([
    row('en', 1, 'idea uno', t('en', 'status.waiting', { session: 'Bloque Cobros', reason: t('en', 'reason.background') })),
    row('en', 2, 'idea dos', t('en', 'status.inBox', { session: 'Bloque Cobros' }))
  ])
})

test('foco 4: un número fuera de rango o mal escrito responde y no escribe nada', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  await park($, 'dos')
  const before = w.files.get(LOG)
  expect((await park($, 'rm 99')).text).toBe(t('en', 'notFound', { n: 99 }))
  expect((await park($, 'edit 3 otro texto')).text).toBe(t('en', 'notFound', { n: 3 }))
  expect((await park($, 'up 99')).text).toBe(t('en', 'notFound', { n: 99 }))
  expect((await park($, 'mv 99 1')).text).toBe(t('en', 'notFound', { n: 99 }))
  const bad = await park($, 'mv 2')
  expect(bad.text).toMatch(/^Usage: \/park mv N M/)
  expect(w.files.get(LOG)).toBe(before)
})

test('/park mv 2 1 y luego list: el orden se invierte', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'primero')
  await park($, 'segundo')
  expect((await park($, 'mv 2 1')).text).toBe(t('en', 'moved', { n: 2 }))
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'segundo'), row('en', 2, 'primero')])
})

test('mv N M deja N en la posición M; más allá del final, al final (R8)', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  for (const text of ['a', 'b', 'c']) await park($, text)
  await park($, 'mv 1 2')
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'b'), row('en', 2, 'a'), row('en', 3, 'c')])
  await park($, 'mv 1 9')
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'a'), row('en', 2, 'c'), row('en', 3, 'b')])
})

test('up N sube un lugar; up 1 responde movido y no escribe (R7)', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  for (const text of ['a', 'b', 'c']) await park($, text)
  expect((await park($, 'up 3')).text).toBe(t('en', 'moved', { n: 3 }))
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'a'), row('en', 2, 'c'), row('en', 3, 'b')])
  const before = w.files.get(LOG)
  expect((await park($, 'up 1')).text).toBe(t('en', 'moved', { n: 1 }))
  expect(w.files.get(LOG)).toBe(before)
})

test('edit y rm cambian la pila y responden sin el texto', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  await park($, 'dos')
  const edited = await park($, 'edit 1 uno corregido')
  expect(edited.text).toBe(t('en', 'edited', { n: 1 }))
  const removed = await park($, 'rm 2')
  expect(removed.text).toBe(t('en', 'removed', { n: 2 }))
  expect(w.events().slice(2)).toEqual([
    expect.objectContaining({ type: 'edit', id: 's-s1:0', text: 'uno corregido' }),
    expect.objectContaining({ type: 'remove', id: 's-s1:1' })
  ])
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'uno corregido')])
})

test('sin argumentos, y run, now y cancel hasta que existan, responden la ayuda (R3)', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  const before = w.files.get(LOG)
  for (const args of ['', 'run', 'run 1', 'now 1', 'cancel 1']) {
    expect((await park($, args)).text).toBe(MESSAGES.en['cmd.help'])
  }
  expect(w.files.get(LOG)).toBe(before)
})

test('con language es las respuestas salen de MESSAGES.es', { options: { language: 'es' } }, async ($, on) => {
  world(on)
  await start($)
  expect((await park($, 'revisar logs')).text).toBe(t('es', 'added', { n: 1 }))
  expect((await park($, 'rm 9')).text).toBe(t('es', 'notFound', { n: 9 }))
  expect((await park($, '')).text).toBe(MESSAGES.es['cmd.help'])
})

test('con language en las respuestas salen de MESSAGES.en', { options: { language: 'en' } }, async ($, on) => {
  world(on)
  await start($)
  expect((await park($, 'revisar logs')).text).toBe(t('en', 'added', { n: 1 }))
  expect((await park($, 'rm 9')).text).toBe(t('en', 'notFound', { n: 9 }))
  expect((await park($, '')).text).toBe(MESSAGES.en['cmd.help'])
})

// Los dos idiomas: así la prueba no depende del idioma del sistema donde corre
for (const [setting, lang] of [['spanish', 'es'], ['english', 'en']] as const) {
  test(`con language auto manda el idioma de los ajustes de Claude Code (${setting})`, { options: { language: 'auto' } }, async ($, on) => {
    const w = world(on)
    w.settings.language = setting
    await start($)
    expect((await park($, 'revisar logs')).text).toBe(t(lang, 'added', { n: 1 }))
  })
}

/** El registro que deja un comando en la conversación. */
const commandRecord = (name: string, args: string) => ({
  message: {
    type: 'user' as const,
    role: 'user' as const,
    content: [{
      type: 'text' as const,
      text: `<command-name>/${name}</command-name>\n<command-message>${name}</command-message>\n<command-args>${args}</command-args>`
    }]
  },
  door: 'command' as const,
  origin: { kind: 'composer' as const },
  uuid: `u-${name}`
})
const storedText = (result: Awaited<ReturnType<Engine['session']['append']>>) => {
  if ('deny' in result && result.deny !== undefined) throw new Error(result.deny)
  return result.message.content.map(block => ('text' in block ? block.text : '')).join('')
}

test('session.append borra los argumentos de /park y no toca los de otro comando', async ($, on) => {
  world(on)
  await start($)
  const parked = storedText(await $.session.append(commandRecord('park', 'revisar logs')))
  expect(parked).toContain('<command-args></command-args>')
  expect(parked).toContain('<command-name>/park</command-name>')
  expect(parked).not.toContain('revisar')

  const qualified = storedText(await $.session.append(commandRecord('park:park', 'revisar logs')))
  expect(qualified).toContain('<command-args></command-args>')

  // Un texto que incluye la etiqueta de cierre no deja ver lo que sigue
  const tricky = storedText(await $.session.append(commandRecord('park', 'a </command-args> secreto')))
  expect(tricky).not.toContain('secreto')

  const other = storedText(await $.session.append(commandRecord('after', 'revisar logs')))
  expect(other).toContain('<command-args>revisar logs</command-args>')
})

const turnStart = ($: Engine, agentId?: string) => $.turn.start({ text: 'work', turnId: 't1', agentId })
const turnComplete = ($: Engine, reason: 'answer' | 'aborted' = 'answer') =>
  $.turn.complete({ answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: 't1', reason })
const stop = ($: Engine, extra: { background_tasks?: object[]; session_crons?: object[] }) =>
  $.classic.Stop({ session_id: 's1', transcript_path: '', cwd: ROOT, hook_event_name: 'Stop', stop_hook_active: false, ...extra } as never)
const workflow = { id: 't', type: 'workflow', status: 'running', description: '' }

test('al arrancar escribe el registro de la sesión en idle, con cuenta y superficie', async ($, on) => {
  const w = world(on)
  await start($)
  expect(w.record()).toEqual({
    v: 1, id: 's1', slug: 'c-proyectos-demo', root: 'c:/proyectos/demo', name: '', account: 'default',
    surface: 'terminal', state: 'idle', beat: 1_000
  })
})

test('la superficie nula queda como terminal y la cuenta sale de CLAUDE_CONFIG_DIR', async ($, on) => {
  const w = world(on, { CLAUDE_CONFIG_DIR: String.raw`C:\Users\tester\.claude-cuenta3` })
  w.session.surface = null
  await start($)
  expect(w.record()).toMatchObject({ surface: 'terminal', account: '.claude-cuenta3' })
  w.session.surface = 'vscode'
  await w.clock.advance(5_000)
  expect(w.record()).toMatchObject({ surface: 'vscode' })
})

test('el nombre sale de la primera línea, hasta 40 caracteres, del primer mensaje del dueño', async ($, on) => {
  const w = world(on)
  w.session.messages = [
    { role: 'user', text: '<command-name>/park</command-name>', toolUses: [] },
    { role: 'user', text: `${'x'.repeat(50)}\nsegunda línea`, toolUses: [] },
    { role: 'user', text: 'otro', toolUses: [] }
  ]
  await start($)
  expect(w.record().name).toBe('x'.repeat(40))
})

test('sin mensajes al arrancar, el nombre sale del primer prompt del dueño y no de un mensaje del sistema', async ($, on) => {
  const w = world(on)
  await start($)
  expect(w.record().name).toBe('')
  await $.prompt.submit({ text: 'aviso', isMeta: true, wait: false, origin: { kind: 'task-notification' } })
  expect(w.record().name).toBe('')
  await $.prompt.submit({ text: 'arreglar el login\ny luego el logout', wait: false, origin: { kind: 'composer' } })
  expect(w.record().name).toBe('arreglar el login')
  await $.prompt.submit({ text: 'otro', wait: false, origin: { kind: 'composer' } })
  expect(w.record().name).toBe('arreglar el login')
})

test('el latido se escribe cada BEAT_MS', async ($, on) => {
  const w = world(on)
  await start($)
  await w.clock.advance(5_000)
  expect(w.record().beat).toBe(6_000)
  await w.clock.advance(5_000)
  expect(w.record().beat).toBe(11_000)
})

test('turn.start del lazo principal pone busy; el de un subagente no', async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($, 'a1')
  expect(w.record().state).toBe('idle')
  await turnStart($)
  expect(w.record().state).toBe('busy')
  await turnComplete($)
  expect(w.record().state).toBe('idle')
})

test('classic.Stop con tareas en segundo plano y turn.complete: background, en cualquier orden', async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($)
  await stop($, { background_tasks: [workflow] })
  await turnComplete($)
  expect(w.record().state).toBe('background')
  await stop($, { background_tasks: [] })
  expect(w.record().state).toBe('idle')
  // al revés: turn.complete antes del Stop
  await turnStart($)
  await turnComplete($)
  await stop($, { background_tasks: [workflow] })
  expect(w.record().state).toBe('background')
})

test('las session_crons no cuentan como segundo plano', async ($, on) => {
  const w = world(on)
  await start($)
  await stop($, { session_crons: [{ id: 'c1' }], background_tasks: [] })
  expect(w.record().state).toBe('idle')
})

test('session.end cancela lo que esperaba a esta sesión (waiting e in-box) y deja beat 0; sigue pendiente si la sesión vuelve a latir', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const ext = (n: number, at: number, data: object) => JSON.stringify({ v: 1, w: 'x-ext', n, at, ...data })
  w.files.set(`${WS}/log/x-ext.jsonl`, [
    ext(0, 100, { type: 'add', id: 'x-ext:0', text: 'uno' }),
    ext(1, 200, { type: 'add', id: 'x-ext:1', text: 'dos' }),
    ext(2, 300, { type: 'add', id: 'x-ext:2', text: 'tres' }),
    ext(3, 400, { type: 'run', id: 'x-ext:0', target: 's1' }),
    ext(4, 500, { type: 'run', id: 'x-ext:1', target: 's1' }),
    ext(5, 600, { type: 'in-box', id: 'x-ext:1', session: 's1' }),
    ext(6, 700, { type: 'run', id: 'x-ext:2', target: 's2' })
  ].join('\n') + '\n')
  // s2 está viva: lo que espera a otra sesión no se toca
  w.files.set(`${WS}/sessions/s2.json`, JSON.stringify({
    v: 1, id: 's2', slug: 'c-proyectos-demo', root: 'c:/proyectos/demo', name: 'Otra',
    account: 'default', surface: 'vscode', state: 'idle', beat: 1_000
  }))
  await start($)
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  expect(w.events()).toEqual([
    expect.objectContaining({ type: 'cancel', id: 'x-ext:0' }),
    expect.objectContaining({ type: 'cancel', id: 'x-ext:1' })
  ])
  expect(w.record().beat).toBe(0)
  // sin latidos después del cierre
  await w.clock.advance(10_000)
  expect(w.record().beat).toBe(0)
  // el mismo id vuelve a latir (reinicio, R13): lo cancelado sigue pendiente y lo de s2, esperando
  await start($)
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([
    row('en', 1, 'uno', t('en', 'status.pending')),
    row('en', 2, 'dos', t('en', 'status.pending')),
    row('en', 3, 'tres', t('en', 'status.waiting', { session: 'Otra', reason: t('en', 'reason.turn') }))
  ])
})

test('un turn.complete de un subagente no cambia el estado de la sesión', async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer', agentId: 'a1' })
  expect(w.record().state).toBe('busy')
})

test('R16: tras un /resume en el mismo proceso la sesión sigue con el id nuevo y su raíz guardada', async ($, on) => {
  // la sesión a la que se vuelve ya había arrancado antes en otra raíz
  const w = world(on, {}, { 'root:s7': 'c:/proyectos/vieja' })
  await start($)
  w.session.id = 's7'
  w.session.root = String.raw`C:\Proyectos\Nueva`
  await $.session.end({ reason: 'resume', sessionId: 's1', resume: { id: 's7' } })
  expect(w.record('s1')).toMatchObject({ id: 's1', beat: 0 })
  expect(JSON.parse(w.files.get('C:/Users/tester/.park/ws/c-proyectos-vieja/sessions/s7.json') ?? 'null')).toMatchObject({ id: 's7', state: 'idle', beat: 1_000 })
  await w.clock.advance(5_000)
  expect(JSON.parse(w.files.get('C:/Users/tester/.park/ws/c-proyectos-vieja/sessions/s7.json') ?? 'null').beat).toBe(6_000)
})

test('si falla $.store, /park se registra igual y la raíz sale de la sesión', async ($, on) => {
  const w = world(on, {}, 'fails')
  await start($)
  expect(w.commands).toHaveLength(1)
  expect(w.record()).toMatchObject({ id: 's1', root: 'c:/proyectos/demo' })
})

test('R12: tras /clear la sesión vieja se cierra y sigue una nueva con su registro y su escritor', async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'primera conversación', toolUses: [] }]
  await start($)
  expect(w.record().name).toBe('primera conversación')
  w.session.id = 's2'
  w.session.messages = []
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  expect(w.record('s1')).toMatchObject({ id: 's1', beat: 0, name: 'primera conversación' })
  expect(w.record('s2')).toMatchObject({ id: 's2', state: 'idle', name: '', beat: 1_000 })
  await park($, 'otra')
  expect(w.files.get(`${WS}/log/s-s2.jsonl`)).toContain('"related":{"session":"s2","name":"","account":"default"}')
  // el latido de la nueva sesión sigue y el de la vieja no
  await w.clock.advance(5_000)
  expect(w.record('s2').beat).toBe(6_000)
  expect(w.record('s1').beat).toBe(0)
})

test('R13: un session.start repetido de la misma sesión reusa la raíz guardada; otra sesión guarda la suya', async ($, on) => {
  const w = world(on)
  await start($)
  w.session.root = String.raw`C:\Proyectos\Otra`
  await start($)
  expect(w.files.has(`${WS}/sessions/s1.json`)).toBe(true)
  expect(w.files.has('C:/Users/tester/.park/ws/c-proyectos-otra/sessions/s1.json')).toBe(false)
  // una sesión con otro id arranca en la raíz de ahora
  w.session.id = 's9'
  await start($)
  expect(w.files.has('C:/Users/tester/.park/ws/c-proyectos-otra/sessions/s9.json')).toBe(true)
})
