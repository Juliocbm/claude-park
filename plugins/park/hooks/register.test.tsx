// Pruebas del mod contra el motor: `claude plugin test ./plugins/park`
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { MESSAGES, t } from '../src/core/i18n.js'
import { STALE_MS } from '../src/core/sessions.js'
import { workspaceSlug } from '../src/core/workspace.js'

// `claude plugin test` 2.1.332 lee `\\` de un literal de este archivo como `\`: las rutas con
// barra invertida se escriben con String.raw y una sola barra, y nunca con `\\`.
const BACKSLASH = String.fromCharCode(92)
const HOME = String.raw`C:\Users\tester`
const ROOT = String.raw`C:\Proyectos\Demo`
// En Windows la raíz va en minúsculas y la base con `/` (R1, R2); el slug termina en el hash de la raíz (R28)
const wsOf = (root: string) => `C:/Users/tester/.park/ws/${workspaceSlug(root)}`
const SLUG = workspaceSlug('c:/proyectos/demo')
const WS = wsOf('c:/proyectos/demo')

type Lang = 'en' | 'es'

/**
 * Todo lo que hay debajo del mod, contestado desde memoria: la sesión, el reloj,
 * las variables de entorno, los ajustes, los archivos, el registro de comandos y
 * las líneas de `ui.log`.
 */
function world (on: On, env: Record<string, string> = {}, store: Record<string, unknown> | 'fails' = {}) {
  const clock = mock.clock(on, { now: 1_000 })
  mock.env(on, { USERPROFILE: HOME, ...env })
  // El almacén propio del mod (`$.store`), en memoria y a la vista de la prueba
  const kv = new Map<string, unknown>(store === 'fails' ? [] : Object.entries(store))
  if (store === 'fails') {
    on('store.get', () => ({ deny: 'store down' }))
    on('store.set', () => ({ deny: 'store down' }))
  } else {
    on('store.get', ($, e) => ({ value: kv.get(e.key) }))
    on('store.set', ($, e) => {
      kv.set(e.key, JSON.parse(JSON.stringify(e.value)))
      return { value: undefined }
    })
  }
  // Los archivos, con la hora (la del reloj, y un poco más en cada escritura: dos escrituras nunca tienen la
  // misma) a la que se escribió cada uno, la plante la prueba o el mod
  const stamps = new Map<string, number>()
  let written = 0
  const files = new (class extends Map<string, string> {
    set (path: string, text: string) {
      stamps.set(path, clock.now() + ++written / 1e6)
      return super.set(path, text)
    }
  })()
  const logs: string[] = []
  const commands: { name: string; description: string; argumentHint?: string; immediate?: true }[] = []
  const settings: Record<string, unknown> = {}
  // Lo que cambia entre pruebas: el id de la sesión (cambia con /clear), la raíz, su conversación y la superficie
  // `surfaces`: lo que contesta `$.session.surfaces()` (el REPL en la terminal; vacío en un `claude -p`)
  const session = { id: 's1', root: ROOT, surface: 'terminal' as string | null, surfaces: ['terminal'] as string[], messages: [] as { role: 'user' | 'assistant'; text: string; toolUses: [] }[], transcriptPath: '' }
  // La caja del chat y lo que la sesión recibe: lo escrito en la caja, los mensajes, los comandos, los avisos y la línea de estado
  // `typeAfterRead`: lo que el dueño teclea justo después de que el mod lee la caja
  const box = { text: '', typeAfterRead: '' }
  const fill: { isFilled: boolean; refusal?: 'dialog' } = { isFilled: true }
  const submit: { drop?: string } = {}
  const fills: string[] = []
  const fillModes: string[] = []
  const prompts: { text: string; origin: unknown }[] = []
  const runs: { command: string; args: string; origin: unknown }[] = []
  // Los comandos que existen en la sesión (`$.command.list()`) y las fallas de `command.list` y de `command.run` del mod
  const commandNames = ['compact', 'clear', 'park']
  const failures: { list?: string; run?: string } = {}
  // Escribir en la carpeta de registros falla (`log`), o empieza a fallar justo después de entregar (`after`)
  const writes: { log?: string; after?: 'submit' | 'fill' } = {}
  const toasts: string[] = []
  const statuses: (string | undefined)[] = []
  // Cuántas veces se listó la carpeta de registros de la pila, cada archivo leído y los trozos pedidos
  // (`offset`/`length`); `deny`: los archivos cuya lectura falla
  const reads = { log: 0, files: [] as string[], ranges: [] as { path: string; offset?: number; length?: number }[], deny: new Set<string>() }
  // `$.ui.ask` (un `tool.call` de AskUserQuestion): lo que se preguntó y las respuestas que da el dueño, en orden
  // (un texto es la etiqueta o lo escrito en «Other»; `null`, cerrar el diálogo). `$.ui.copy`: lo copiado.
  const asks: { question: string; options: string[] }[] = []
  const answers: (string | null)[] = []
  const copies: string[] = []
  // Se llama al preguntar, antes de que conteste el dueño
  const onAsk: { run?: () => void } = {}
  // Lo que pasa mientras el mod lee la caja (`read`) o lista los comandos (`list`), antes de que se le conteste
  const during: { read?: () => Promise<void>; list?: () => Promise<void> } = {}
  const copy: { fails?: 'no-surface' | 'no-clipboard' | 'unanswered' | 'refused' } = {}
  // El id que da el siguiente Bash en segundo plano
  const bash = { backgroundTaskId: 'bg1' }
  // El id que da el siguiente Agent en segundo plano, y los agentes que lista `$.agent.list()` (`listFails`: rechaza)
  const agent = { id: 'a21e', list: [] as { id: string; status: string }[], listFails: false }

  // El motor entrega a los hooks de fs la ruta ya resuelta, con `\` en Windows
  const key = (path: string) => path.split(BACKSLASH).join('/')
  const isDir = (path: string) => [...files.keys()].some(file => file.startsWith(`${path}/`))

  on('session.id', () => ({ value: session.id }))
  on('session.root', () => ({ value: session.root }))
  on('session.surface', () => ({ value: session.surface as never }))
  on('session.surfaces', () => ({ value: [...session.surfaces] as never }))
  on('session.messages', () => ({ value: session.messages }))
  on('prompt.submit', ($, e) => {
    prompts.push({ text: e.text, origin: e.origin })
    if (submit.drop !== undefined) return { drop: submit.drop }
    // Lo que manda el dueño sale de su caja (el aviso de una tarea no la toca)
    if (e.origin.kind !== 'plugin' && e.origin.kind !== 'task-notification' && !e.isMeta) box.text = ''
    if (e.origin.kind === 'plugin' && writes.after === 'submit') writes.log = 'EBUSY: resource busy'
    return { text: e.text }
  })
  on('prompt.read', async () => {
    const text = box.text
    box.text += box.typeAfterRead
    box.typeAfterRead = ''
    await during.read?.()
    return { value: { text, cursor: text.length } }
  })
  on('prompt.fill', ($, e) => {
    fills.push(e.text)
    fillModes.push(e.mode)
    if (fill.isFilled) box.text = e.mode === 'append' ? box.text + e.text : e.text
    if (writes.after === 'fill') writes.log = 'EBUSY: resource busy'
    return { ...fill }
  })
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.status', ($, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  // Bash en segundo plano (`run_in_background`) contesta, como en la sonda, con el id de su tarea
  on('tool.call', { tool: 'Bash' }, ($, e) => ({
    result: { stdout: '', stderr: '', interrupted: false, isImage: false, ...(e.run_in_background === true ? { backgroundTaskId: bash.backgroundTaskId } : {}) }
  }))
  // Un Agent en segundo plano contesta `async_launched` con su agentId
  on('tool.call', { tool: 'Agent' }, () => ({
    result: { status: 'async_launched', agentId: agent.id, description: 'review', prompt: 'review', outputFile: '' } as never
  }))
  on('agent.list', () => agent.listFails
    ? { deny: 'agents down' }
    : { value: agent.list.map(({ id, status }) => ({ id, status, description: 'review', type: 'general-purpose', kind: 'local_agent' })) as never })
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))
  on('session.info', () => ({ value: { transcriptPath: session.transcriptPath, platform: 'windows' as const } }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('settings.read', () => ({ value: settings }))
  on('command.register', ($, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('command.run', ($, e) => {
    runs.push({ command: e.command, args: e.args, origin: e.origin })
    if (failures.run !== undefined && e.origin.kind === 'plugin') throw new Error(failures.run)
    return { text: 'no plugin answered' }
  })
  on('command.list', async () => {
    await during.list?.()
    return failures.list !== undefined
      ? { deny: failures.list }
      : { value: commandNames.map(name => ({ name, description: '', source: 'builtin' as never })) }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
    const [q] = e.questions
    asks.push({ question: q?.question ?? '', options: (q?.options ?? []).map(option => option.label) })
    onAsk.run?.()
    const answer = answers.shift()
    if (answer === undefined || answer === null) return { deny: 'dismissed' }
    return { result: { questions: e.questions, answers: { [q?.question ?? '']: answer } } }
  })
  on('ui.copy', ($, e) => {
    copies.push(e.text)
    return { value: copy.fails === undefined ? { isCopied: true as const } : { isCopied: false as const, reason: copy.fails } }
  })
  on('ui.log', ($, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  on('fs.exists', ($, e) => ({ value: files.has(key(e.path)) || isDir(key(e.path)) }))
  on('fs.read', ($, e) => {
    reads.files.push(key(e.path))
    if (reads.deny.has(key(e.path))) return { deny: `EACCES: ${e.path}` }
    const text = files.get(key(e.path))
    if (text === undefined) return { deny: `ENOENT: ${e.path}` }
    if (e.offset === undefined && e.length === undefined) return { value: text }
    // Como el motor: solo esos bytes del archivo
    reads.ranges.push({ path: key(e.path), offset: e.offset, length: e.length })
    const bytes = new TextEncoder().encode(text)
    const from = e.offset ?? 0
    return { value: new TextDecoder().decode(bytes.slice(from, e.length === undefined ? undefined : from + e.length)) }
  })
  on('fs.stat', ($, e) => {
    const text = files.get(key(e.path))
    return text === undefined
      ? { deny: `stat failed: ENOENT` }
      : { value: { kind: 'file' as const, size: new TextEncoder().encode(text).length, mtimeMs: stamps.get(key(e.path)) ?? 0, isLink: false } }
  })
  on('fs.write', ($, e) => {
    if (writes.log !== undefined && key(e.path).startsWith(`${WS}/log/`)) return { deny: writes.log }
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  on('fs.list', ($, e) => {
    if (key(e.path) === `${WS}/log`) reads.log++
    const prefix = `${key(e.path)}/`
    const names = new Set<string>()
    for (const file of files.keys()) if (file.startsWith(prefix)) names.add(file.slice(prefix.length).split('/')[0] ?? '')
    if (names.size === 0) return { deny: `ENOENT: ${e.path}` }
    // Como `$.fs.list`: el tamaño (bytes) y la hora de un archivo; 0 para una carpeta
    return {
      value: [...names].map(name => {
        const text = files.get(`${prefix}${name}`)
        return text === undefined
          ? { name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }
          : { name, kind: 'file' as const, size: new TextEncoder().encode(text).length, mtimeMs: stamps.get(`${prefix}${name}`) ?? 0, isLink: false }
      })
    }
  })

  // El registro propio de la sesión `id`: `s-<id>-<8 al azar>.jsonl`, uno por proceso (R31); si hay varios, el
  // último que se escribió (el de este proceso)
  const logOf = (id = 's1') => {
    const prefix = `${WS}/log/s-${id}-`
    return [...files.keys()]
      .filter(file => file.startsWith(prefix) && /^[a-z0-9]{8}[.]jsonl$/.test(file.slice(prefix.length)))
      .sort((a, b) => (stamps.get(b) ?? 0) - (stamps.get(a) ?? 0))[0]
  }
  const log = (id = 's1') => {
    const file = logOf(id)
    return file === undefined ? undefined : files.get(file)
  }
  const writer = (id = 's1') => logOf(id)?.slice(`${WS}/log/`.length, -'.jsonl'.length) ?? ''
  const events = (id = 's1') => (log(id) ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line))
  const record = (id = 's1') => JSON.parse(files.get(`${WS}/sessions/${id}.json`) ?? 'null')
  return { clock, kv, files, log, writer, logs, commands, settings, session, events, record, box, fill, submit, fills, fillModes, prompts, runs, failures, writes, toasts, statuses, reads, asks, answers, copies, copy, onAsk, during, bash, agent }
}
type World = ReturnType<typeof world>

/** Los eventos de otro escritor (la extensión), en el orden dado. */
function writeExt (w: World, events: object[]) {
  w.files.set(`${WS}/log/x-ext.jsonl`, events.map((data, n) => JSON.stringify({ v: 1, w: 'x-ext', n, at: 100 + n, ...data })).join('\n') + '\n')
}
/** Un `add` por texto y luego su `run` hacia la sesión: los elementos `x-ext:0`, `x-ext:1`… en espera. */
const waitingFor = (texts: string[], target = 's1') => [
  ...texts.map((text, i) => ({ type: 'add', id: `x-ext:${i}`, text })),
  ...texts.map((_, i) => ({ type: 'run', id: `x-ext:${i}`, target }))
]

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
    id: expect.stringMatching(/^s-s1-[a-z0-9]{8}:0$/),
    w: expect.stringMatching(/^s-s1-[a-z0-9]{8}$/),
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
  expect(answer.text).toBe(t('en', 'listShown.one', { count: 1 }))
  expect(answer.text).not.toContain('revisar')
})

test('/park list con la pila vacía lo dice en ui.log', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  const answer = await park($, 'list')
  expect(w.logs).toEqual([t('en', 'listEmpty')])
  expect(answer.text).toBe(t('en', 'listShown.other', { count: 0 }))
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
    v: 1, id: 's2', slug: SLUG, root: 'c:/proyectos/demo', name: 'Bloque Cobros',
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
  const before = w.log()
  expect((await park($, 'rm 99')).text).toBe(t('en', 'notFound', { n: 99 }))
  expect((await park($, 'edit 3 otro texto')).text).toBe(t('en', 'notFound', { n: 3 }))
  expect((await park($, 'up 99')).text).toBe(t('en', 'notFound', { n: 99 }))
  expect((await park($, 'mv 99 1')).text).toBe(t('en', 'notFound', { n: 99 }))
  const bad = await park($, 'mv 2')
  expect(bad.text).toMatch(/^Usage: \/park mv N M/)
  expect(w.log()).toBe(before)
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
  const before = w.log()
  expect((await park($, 'up 1')).text).toBe(t('en', 'moved', { n: 1 }))
  expect(w.log()).toBe(before)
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
    expect.objectContaining({ type: 'edit', id: `${w.writer()}:0`, text: 'uno corregido' }),
    expect.objectContaining({ type: 'remove', id: `${w.writer()}:1` })
  ])
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'uno corregido')])
})

test('sin argumentos responde la ayuda y no escribe', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  const before = w.log()
  expect((await park($, '')).text).toBe(MESSAGES.en['cmd.help'])
  expect(w.log()).toBe(before)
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
/** Claude deja un comando corriendo en segundo plano: el resultado de Bash trae `id`, el de su tarea. */
const launch = ($: Engine, w: World, id: string, agentId?: string) => {
  w.bash.backgroundTaskId = id
  return $.tool.call({ tool: 'Bash', command: 'npm run dev', run_in_background: true, agentId })
}
/** Un turno con respuesta que deja la tarea `id` en segundo plano. */
const leaveInBackground = async ($: Engine, w: World, id = 'bg1') => {
  await turnStart($)
  await launch($, w, id)
  await turnComplete($)
}
/**
 * El aviso que manda el motor sobre la tarea `id`, como en la sonda: sin `status` es uno que no la termina
 * (un evento de Monitor). `turnId`: llega dentro de ese turno.
 */
const notify = ($: Engine, id: string, status?: string, turnId?: string) => $.prompt.submit({
  text: notice(id, status),
  wait: false,
  origin: { kind: 'task-notification' },
  ...(turnId === undefined ? {} : { turnId })
})
const notice = (id: string, status?: string) => [
  '<task-notification>', `<task-id>${id}</task-id>`, '<tool-use-id>toolu_01</tool-use-id>', `<output-file>C:/tmp/tasks/${id}.output</output-file>`,
  ...(status === undefined ? ['<event>ready</event>'] : [`<status>${status}</status>`, `<summary>Background command "npm run dev" ${status}</summary>`]),
  '</task-notification>'
].join('\n')

test('al arrancar escribe el registro de la sesión en idle, con cuenta y superficie', async ($, on) => {
  const w = world(on)
  await start($)
  expect(w.record()).toEqual({
    v: 1, id: 's1', slug: SLUG, root: 'c:/proyectos/demo', name: '', account: 'default',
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

// El bloque que una extensión (Claude in Chrome) pone delante del primer mensaje del dueño
const INJECTED = ['<browser_instruction># Claude in Chrome', '', 'Use the browser tools to read pages.', '- Never type passwords', '</browser_instruction>'].join('\n')

test('R24: el nombre salta el bloque inyectado delante del mensaje y toma la primera línea del dueño', async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: `${INJECTED}\narreglar el login\notra línea`, toolUses: [] }]
  await start($)
  expect(w.record().name).toBe('arreglar el login')
})

test('R24: un mensaje que solo trae etiquetas no da nombre: sale del siguiente, sin sus líneas que empiezan con <', async ($, on) => {
  const w = world(on)
  w.session.messages = [
    { role: 'user', text: INJECTED, toolUses: [] },
    { role: 'user', text: '<nota sin cierre\n  revisar el webhook  \nmás', toolUses: [] }
  ]
  await start($)
  expect(w.record().name).toBe('revisar el webhook')
})

test('R24: en el primer prompt del dueño (VS Code) también se salta lo inyectado', async ($, on) => {
  const w = world(on)
  await start($)
  await $.prompt.submit({ text: INJECTED, wait: false, origin: { kind: 'sdk' } })
  expect(w.record().name).toBe('')
  await $.prompt.submit({ text: `${INJECTED}\nsegunda idea`, wait: false, origin: { kind: 'sdk' } })
  expect(w.record().name).toBe('segunda idea')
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

test('una tarea que Claude deja en segundo plano cuenta hasta el aviso de su fin; otro aviso no la termina', async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($)
  // el mod devuelve lo que contestó la herramienta, sin cambiarlo
  expect(await launch($, w, 'bg1')).toEqual({ result: { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: 'bg1' } })
  await launch($, w, 'bg2')
  await turnComplete($)
  expect(w.record().state).toBe('background')
  // un evento sin estado final y el fin de otra tarea no la sacan
  await notify($, 'bg1')
  await notify($, 'otra', 'completed')
  await notify($, 'bg2', 'killed')
  await w.clock.settle()
  expect(w.record().state).toBe('background')
  await notify($, 'bg1', 'completed')
  await w.clock.settle()
  expect(w.record().state).toBe('idle')
})

test('R27: el aviso de fin que llega pegado al mensaje del dueño (dentro de un recordatorio) saca la tarea y entrega', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w, 'a21e')
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  await owner($, `listo\n<system-reminder>\nA background task finished.\n${notice('a21e', 'completed')}\n</system-reminder>`)
  await w.clock.settle()
  expect(w.record().state).toBe('idle')
  expect(w.fills).toEqual(['uno'])
})

test('R27: dos avisos de fin en un mismo texto sacan las dos tareas', async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($)
  await launch($, w, 'bg1')
  await launch($, w, 'bg2')
  await turnComplete($)
  expect(w.record().state).toBe('background')
  await $.prompt.submit({ text: `${notice('bg1', 'completed')}\n${notice('bg2', 'failed')}`, wait: false, origin: { kind: 'task-notification' } })
  await w.clock.settle()
  expect(w.record().state).toBe('idle')
})

/** Claude deja un agente en segundo plano: el resultado del Agent trae `async_launched` y su agentId. */
const launchAgent = async ($: Engine, w: World, id: string) => {
  w.agent.id = id
  await turnStart($)
  await $.tool.call({ tool: 'Agent', description: 'review', prompt: 'review the branch' })
  await turnComplete($)
}

test('R27: un agente que $.agent.list() da por terminado sale de la cuenta antes de entregar; uno que no aparece, no', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await launchAgent($, w, 'a21e')
  expect(w.record().state).toBe('background')
  // corriendo, esperando su propio trabajo, o ya fuera de la lista (el motor lo quita segundos después de terminar): sigue esperando
  w.agent.list = [{ id: 'a21e', status: 'running' }]
  await w.clock.advance(POLL)
  w.agent.list = [{ id: 'a21e', status: 'waiting' }]
  await w.clock.advance(POLL)
  w.agent.list = []
  await w.clock.advance(POLL)
  // si la lista falla, tampoco
  w.agent.list = [{ id: 'a21e', status: 'completed' }]
  w.agent.listFails = true
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  expect(w.record().state).toBe('background')
  w.agent.listFails = false
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.record().state).toBe('idle')
})

test('R27: la lista de agentes no saca una tarea que no lanzó un agente, aunque lleve su mismo id', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w, 'bg1')
  await launchAgent($, w, 'a1')
  w.agent.list = [{ id: 'a1', status: 'running' }, { id: 'bg1', status: 'completed' }]
  await w.clock.advance(POLL)
  w.agent.list = [{ id: 'a1', status: 'completed' }, { id: 'bg1', status: 'completed' }]
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  expect(w.record().state).toBe('background')
  // el aviso del Bash sí lo saca
  await notify($, 'bg1', 'completed')
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
})

test('solo cuenta lo que lanza el lazo principal; un Bash en primer plano no cuenta', async ($, on) => {
  const w = world(on)
  await start($)
  await launch($, w, 'sub1', 'a1')
  await $.tool.call({ tool: 'Bash', command: 'git status' })
  await w.clock.advance(5_000)
  expect(w.record().state).toBe('idle')
  await launch($, w, 'bg1')
  await w.clock.advance(5_000)
  expect(w.record().state).toBe('background')
})

test('al cerrar la sesión se olvida lo que estaba en segundo plano: la que sigue tras /clear arranca libre', async ($, on) => {
  const w = world(on)
  await start($)
  await leaveInBackground($, w)
  expect(w.record().state).toBe('background')
  w.session.id = 's2'
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  expect(w.record('s2')).toMatchObject({ state: 'idle' })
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
    v: 1, id: 's2', slug: SLUG, root: 'c:/proyectos/demo', name: 'Otra',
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
  expect(JSON.parse(w.files.get(`${wsOf('c:/proyectos/vieja')}/sessions/s7.json`) ?? 'null')).toMatchObject({ id: 's7', state: 'idle', beat: 1_000 })
  await w.clock.advance(5_000)
  expect(JSON.parse(w.files.get(`${wsOf('c:/proyectos/vieja')}/sessions/s7.json`) ?? 'null').beat).toBe(6_000)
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
  expect(w.log('s2')).toContain('"related":{"session":"s2","name":"","account":"default"}')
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
  expect(w.files.has(`${wsOf('c:/proyectos/otra')}/sessions/s1.json`)).toBe(false)
  // una sesión con otro id arranca en la raíz de ahora
  w.session.id = 's9'
  await start($)
  expect(w.files.has(`${wsOf('c:/proyectos/otra')}/sessions/s9.json`)).toBe(true)
})

// ── Entrega a la sesión (Tarea 9) ──────────────────────────────────────────────

// Cada cuánto mira una sesión libre si le toca un elemento
const POLL = 2_000
const owner = ($: Engine, text: string, kind: 'composer' | 'sdk' = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } })

test('un elemento en espera llega a la caja vacía tal cual (foco 1: varias líneas, emoji y comillas)', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const text = ['revisar "el webhook" de Stripe 🚀', `la ruta C:${BACKSLASH}tmp con 'comillas' y acentos á`, '\ttercera línea  '].join('\n')
  writeExt(w, waitingFor([text]))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([text])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'in-box', id: 'x-ext:0', session: 's1' })])
  expect(w.toasts).toEqual([t('en', 'toast.inBox', { n: 1 })])
  // el modelo no lo lee: nada se envió como mensaje
  expect(w.prompts).toEqual([])
})

test('con texto en la caja no la pisa y avisa una sola vez; con la caja vacía, entrega', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.box.text = 'lo que el dueño está escribiendo'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  expect(w.events()).toEqual([])
  expect(w.toasts).toEqual([t('en', 'toast.boxBusy', { n: 1 })])
  w.box.text = '  '
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
})

test('si la caja no toma el texto no queda en la caja y se reintenta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.fill.isFilled = false
  w.fill.refusal = 'dialog'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.events()).toEqual([])
  expect(w.toasts).toEqual([])
  w.fill.isFilled = true
  delete w.fill.refusal
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([expect.objectContaining({ type: 'in-box', id: 'x-ext:0' })])
})

test('con delivery send se envía como mensaje del dueño y queda enviado', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.prompts).toEqual([{ text: 'uno', origin: expect.objectContaining({ kind: 'plugin', asUser: true }) }])
  expect(w.fills).toEqual([])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'sent', id: 'x-ext:0', session: 's1', text: 'uno' })])
  expect(w.toasts).toEqual([t('en', 'toast.sent', { n: 1 })])
})

test('con delivery send y un drop no queda enviado, avisa, vuelve a pendiente y no se reintenta', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  w.submit.drop = 'a hook said no'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([expect.objectContaining({ type: 'cancel', id: 'x-ext:0' })])
  expect(w.toasts).toEqual([t('en', 'toast.notDelivered', { n: 1, reason: 'a hook said no' })])
  await w.clock.advance(POLL)
  expect(w.prompts).toHaveLength(1)
})

test('con delivery send un texto que empieza con / corre como comando', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['/compact keep the tests\nand the plan']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.runs).toEqual([{ command: 'compact', args: 'keep the tests\nand the plan', origin: expect.objectContaining({ kind: 'plugin' }) }])
  expect(w.prompts).toEqual([])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'sent', id: 'x-ext:0', text: '/compact keep the tests\nand the plan' })])
})

test('con delivery send un texto con / que no es un comando va a la caja, sin enviarse (R21)', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['/path/to/file please check']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['/path/to/file please check'])
  expect(w.prompts).toEqual([])
  expect(w.runs).toEqual([])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'in-box', id: 'x-ext:0', session: 's1' })])
  expect(w.toasts).toEqual([t('en', 'toast.inBox', { n: 1 })])
  // el dueño lo manda desde su caja y queda enviado
  await owner($, '/path/to/file please check')
  await w.clock.settle()
  expect(w.events().map(e => e.type)).toEqual(['in-box', 'sent'])
})

/** Un comando que corre el dueño desde su caja. */
const ownerCommand = ($: Engine, command: string, args = '') => $.command.run({
  command,
  args,
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 100 }
})

test('un /comando en la caja que el dueño corre queda enviado, y luego llega el siguiente', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['/compact keep the tests', 'dos']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['/compact keep the tests'])
  w.box.text = ''
  await ownerCommand($, 'compact', 'keep the tests')
  await w.clock.settle()
  expect(w.events()).toEqual([
    expect.objectContaining({ type: 'in-box', id: 'x-ext:0' }),
    expect.objectContaining({ type: 'sent', id: 'x-ext:0', session: 's1', text: '/compact keep the tests' })
  ])
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['/compact keep the tests', 'dos'])
})

test('si el dueño corre otro comando, el /comando de la caja vuelve a la pila', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['/compact keep the tests']))
  await start($)
  await w.clock.advance(POLL)
  // el comando que corre otro plugin no es del dueño
  await $.command.run({ command: 'clear', args: '', origin: { kind: 'plugin', name: 'otro' }, presentation: { isFullscreen: false, columns: 100 } })
  await w.clock.settle()
  expect(w.events().map(e => e.type)).toEqual(['in-box'])
  await ownerCommand($, 'clear')
  await w.clock.settle()
  expect(w.events().map(e => `${e.type} ${e.id}`)).toEqual(['in-box x-ext:0', 'back x-ext:0'])
})

test('un comando del dueño no toca un elemento de texto que está en la caja', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['revisar logs']))
  await start($)
  await w.clock.advance(POLL)
  await ownerCommand($, 'clear')
  await w.clock.settle()
  expect(w.events().map(e => e.type)).toEqual(['in-box'])
})

test('con la sesión ocupada no entrega; al terminar el turno con una respuesta, sí', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno', 'dos']))
  await start($)
  await turnStart($)
  await w.clock.settle()
  // ocupada, ni siquiera mira la pila
  const reads = w.reads.log
  await w.clock.advance(POLL)
  expect(w.reads.log).toBe(reads)
  expect(w.fills).toEqual([])
  // sin esperar a la siguiente vuelta: entrega el hook que cierra el turno (R23)
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
  // el dueño lo manda y empieza otro turno: el siguiente llega cuando ese termina
  await owner($, 'uno')
  await turnStart($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno', 'dos'])
})

test('un turno que deja un Bash en segundo plano no entrega; tras el aviso de su fin, el turno que termina con respuesta entrega', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w, 'bgercgl8q')
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  // un aviso que no termina la tarea (un evento de Monitor) la deja esperando
  await notify($, 'bgercgl8q')
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  // el aviso de fin abre su propio turno: `next(e)` resuelve con ese turno ya empezado
  await turnStart($)
  await notify($, 'bgercgl8q', 'completed', 't1')
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
})

test('el aviso de fin con la sesión libre entrega sin esperar la siguiente vuelta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  await notify($, 'bg1', 'failed')
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
  expect(w.record().state).toBe('idle')
})

test('tras un turno cortado con Esc no entrega hasta que otro turno del lazo principal termine con respuesta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await turnStart($)
  await turnComplete($, 'aborted')
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  // la respuesta de un subagente no cuenta
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer', agentId: 'a1' })
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  await turnStart($)
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
})

test('con trabajo en segundo plano no entrega; tras un now del elemento, sí; la línea de estado lo cuenta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  expect(w.statuses.at(-1)).toBe(t('en', 'statusLine', { count: 1, waiting: 1 }))
  writeExt(w, [...waitingFor(['uno']), { type: 'now', id: 'x-ext:0' }])
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.statuses.at(-1)).toBe(t('en', 'statusLine', { count: 1, waiting: 0 }))
})

test('lo que el dueño manda conservando la primera línea deja el elemento enviado; un mensaje que no es suyo, no', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['revisar logs\ncon detalle']))
  await start($)
  await w.clock.advance(POLL)
  await $.prompt.submit({ text: 'aviso', isMeta: true, wait: false, origin: { kind: 'task-notification' } })
  await $.prompt.submit({ text: 'otra cosa', wait: false, origin: { kind: 'plugin', name: 'otro' } })
  await w.clock.settle()
  expect(w.events().map(e => e.type)).toEqual(['in-box'])
  await owner($, 'revisar logs, y además el webhook')
  await w.clock.settle()
  expect(w.events()).toEqual([
    expect.objectContaining({ type: 'in-box', id: 'x-ext:0' }),
    expect.objectContaining({ type: 'sent', id: 'x-ext:0', session: 's1', text: 'revisar logs, y además el webhook' })
  ])
})

test('si el dueño manda otro texto (también desde VS Code, origin sdk) el elemento vuelve a la pila', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['revisar logs']))
  await start($)
  await w.clock.advance(POLL)
  await owner($, 'otra cosa', 'sdk')
  await w.clock.settle()
  expect(w.events()).toEqual([
    expect.objectContaining({ type: 'in-box', id: 'x-ext:0' }),
    expect.objectContaining({ type: 'back', id: 'x-ext:0' })
  ])
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'revisar logs', t('en', 'status.pending'))])
})

test('un mensaje del dueño que no entra (drop) deja el elemento en la caja', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['revisar logs']))
  await start($)
  await w.clock.advance(POLL)
  w.submit.drop = 'blocked'
  await owner($, 'otra cosa')
  await w.clock.settle()
  expect(w.events().map(e => e.type)).toEqual(['in-box'])
})

test('con dos en espera solo se entrega el primero; el segundo, después de que el primero queda enviado', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno', 'dos']))
  await start($)
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  await owner($, 'uno')
  await w.clock.settle()
  expect(w.events().map(e => `${e.type} ${e.id}`)).toEqual(['in-box x-ext:0', 'sent x-ext:0'])
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno', 'dos'])
  expect(w.toasts).toEqual([t('en', 'toast.inBox', { n: 1 }), t('en', 'toast.inBox', { n: 1 })])
})

test('la línea de estado se pone al día tras un /park, también con la sesión ocupada', { options: { language: 'es' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await turnStart($)
  await park($, 'uno')
  await w.clock.settle()
  expect(w.statuses.at(-1)).toBe(t('es', 'statusLine', { count: 1, waiting: 0 }))
  await park($, 'dos')
  await w.clock.settle()
  expect(w.statuses.at(-1)).toBe(t('es', 'statusLine', { count: 2, waiting: 0 }))
})

test('la línea de estado se fija solo cuando cambia', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.statuses).toEqual([t('en', 'statusLine', { count: 0, waiting: 0 })])
  await park($, 'uno')
  await w.clock.advance(POLL)
  expect(w.statuses).toEqual([t('en', 'statusLine', { count: 0, waiting: 0 }), t('en', 'statusLine', { count: 1, waiting: 0 })])
})

test('R29: cada vuelta relee solo el registro que cambió, y no lee el de una sesión que nadie escribe hace STALE_MS', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const EXT = `${WS}/log/x-ext.jsonl`
  const logReads = () => w.reads.files.filter(file => file.startsWith(`${WS}/log/`))
  writeExt(w, [{ type: 'add', id: 'x-ext:0', text: 'uno' }])
  w.files.set(`${WS}/sessions/s9.json`, JSON.stringify({
    v: 1, id: 's9', slug: SLUG, root: 'c:/proyectos/demo', name: 'Cerrada', account: 'default', surface: 'vscode', state: 'idle', beat: 1_000
  }))
  await start($)
  await w.clock.advance(POLL)
  expect(logReads()).toContain(EXT)
  expect(w.reads.files).toContain(`${WS}/sessions/s9.json`)
  w.reads.files.length = 0
  await w.clock.advance(POLL)
  expect(logReads()).toEqual([])
  // otro escritor agrega: se relee solo ese archivo
  writeExt(w, [{ type: 'add', id: 'x-ext:0', text: 'uno' }, { type: 'add', id: 'x-ext:1', text: 'dos' }])
  await w.clock.advance(POLL)
  expect(logReads()).toEqual([EXT])
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'uno'), row('en', 2, 'dos')])
  // pasado STALE_MS sin que nadie escriba el registro de s9, ya no se lee; el de esta sesión, que late, sí
  await w.clock.advance(STALE_MS)
  w.reads.files.length = 0
  await w.clock.advance(POLL)
  expect(w.reads.files).not.toContain(`${WS}/sessions/s9.json`)
  expect(w.reads.files).toContain(`${WS}/sessions/s1.json`)
})

test('al cerrar la sesión deja de mirar la pila', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  const before = w.reads.log
  await w.clock.advance(POLL)
  expect(w.reads.log).toBeGreaterThan(before)
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  const closed = w.reads.log
  await w.clock.advance(10_000)
  expect(w.reads.log).toBe(closed)
})

// ── Fallos al guardar y casos de la revisión (ronda 1) ─────────────────────────

/** Si `text` es el aviso `key` de `#n`, con cualquier motivo. */
const isToast = (text: string | undefined, key: string, n: number) => {
  const [head = '', tail = ''] = t('en', key, { n, reason: '\u0001' }).split('\u0001')
  return text !== undefined && text.startsWith(head) && text.endsWith(tail)
}

test('si no se puede guardar lo enviado no se vuelve a enviar, avisa una vez y se guarda cuando se puede', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  w.writes.after = 'submit'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.prompts).toHaveLength(1)
  expect(w.events()).toEqual([])
  expect(w.toasts).toHaveLength(2)
  expect(w.toasts[0]).toBe(t('en', 'toast.sent', { n: 1 }))
  expect(isToast(w.toasts[1], 'toast.notSaved', 1)).toBe(true)
  expect(w.toasts[1]).toContain('EBUSY')
  // las vueltas siguientes, con la sesión libre, no lo mandan otra vez ni repiten el aviso
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.prompts).toHaveLength(1)
  expect(w.toasts).toHaveLength(2)
  delete w.writes.after
  delete w.writes.log
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([expect.objectContaining({ type: 'sent', id: 'x-ext:0', session: 's1', text: 'uno' })])
  expect(w.prompts).toHaveLength(1)
})

test('al cerrar la sesión guarda lo enviado que faltaba antes del barrido', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  w.writes.after = 'submit'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([])
  delete w.writes.after
  delete w.writes.log
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  expect(w.events().map(e => `${e.type} ${e.id}`)).toEqual(['sent x-ext:0'])
})

test('si no se puede guardar que quedó en la caja no se vuelve a escribir ni avisa caja ocupada, y lo que manda el dueño cuenta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.writes.after = 'fill'
  writeExt(w, waitingFor(['uno', 'dos']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.events()).toEqual([])
  expect(w.toasts[0]).toBe(t('en', 'toast.inBox', { n: 1 }))
  expect(isToast(w.toasts[1], 'toast.notSaved', 1)).toBe(true)
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.toasts).toHaveLength(2)
  // el dueño lo manda mientras sigue sin poder guardarse: queda contado, sin otro aviso
  await owner($, 'uno')
  await w.clock.settle()
  expect(w.toasts).toHaveLength(2)
  delete w.writes.after
  delete w.writes.log
  await w.clock.advance(POLL)
  expect(w.events().map(e => `${e.type} ${e.id}`)).toEqual(['in-box x-ext:0', 'sent x-ext:0', 'in-box x-ext:1'])
  expect(w.fills).toEqual(['uno', 'dos'])
})

test('un /comando con espacios delante se trata igual: corre como comando en send y lo resuelve el comando del dueño en la caja', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['  /compact x']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['  /compact x'])
  await ownerCommand($, 'compact', 'x')
  await w.clock.settle()
  expect(w.events().map(e => `${e.type} ${e.id}`)).toEqual(['in-box x-ext:0', 'sent x-ext:0'])
})

test('con delivery send un /comando con espacios delante corre como comando', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['  /compact x']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.runs).toEqual([expect.objectContaining({ command: 'compact', args: 'x' })])
  expect(w.fills).toEqual([])
})

test('la caja se llena agregando: lo que el dueño teclea entre la lectura y la escritura no se borra', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.box.typeAfterRead = 'k'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.fillModes).toEqual(['append'])
  expect(w.box.text).toBe('kuno')
})

test('un elemento que deja de esperar y vuelve a esperar avisa de nuevo que la caja está ocupada', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.box.text = 'lo que el dueño está escribiendo'
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  await w.clock.advance(POLL)
  expect(w.toasts).toEqual([t('en', 'toast.boxBusy', { n: 1 })])
  writeExt(w, [...waitingFor(['uno']), { type: 'cancel', id: 'x-ext:0' }])
  await w.clock.advance(POLL)
  writeExt(w, [...waitingFor(['uno']), { type: 'cancel', id: 'x-ext:0' }, { type: 'run', id: 'x-ext:0', target: 's1' }])
  await w.clock.advance(POLL)
  expect(w.toasts).toEqual([t('en', 'toast.boxBusy', { n: 1 }), t('en', 'toast.boxBusy', { n: 1 })])
})

test('con delivery send, si $.command.run rechaza, vuelve a pendiente y avisa una sola vez', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  w.failures.run = 'compact is busy'
  writeExt(w, waitingFor(['/compact keep the tests']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([expect.objectContaining({ type: 'cancel', id: 'x-ext:0' })])
  expect(w.toasts).toHaveLength(1)
  // el motor rechaza la llamada con su propio motivo (aquí, el de un hook de prueba que lanza)
  expect(isToast(w.toasts[0], 'toast.notDelivered', 1)).toBe(true)
  await w.clock.advance(POLL)
  expect(w.runs).toHaveLength(1)
  expect(w.toasts).toHaveLength(1)
})

test('con delivery send, si no se pueden listar los comandos, no cancela y lo reintenta en la siguiente vuelta', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  w.failures.list = 'list down'
  writeExt(w, waitingFor(['/compact keep the tests']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.events()).toEqual([])
  expect(w.runs).toEqual([])
  expect(w.toasts).toEqual([])
  delete w.failures.list
  await w.clock.advance(POLL)
  expect(w.runs).toEqual([expect.objectContaining({ command: 'compact', args: 'keep the tests' })])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'sent', id: 'x-ext:0' })])
})

// ── run, now y cancel (Tarea 10) ───────────────────────────────────────────────

/** Una sesión viva de otro dueño, con su latido (por omisión, el de ahora). */
const liveSession = (w: World, id: string, name: string, beat = 1_000) => w.files.set(`${WS}/sessions/${id}.json`, JSON.stringify({
  v: 1, id, slug: SLUG, root: 'c:/proyectos/demo', name, account: 'default', surface: 'vscode', state: 'idle', beat
}))
const types = (w: World) => w.events().map(e => `${e.type} ${e.id}`)

test('run 1 hacia esta sesión escribe run, entrega al instante y responde queued; la pregunta no lleva el texto', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'secreto del dueño')
  w.answers.push(t('en', 'ask.thisSession'))
  const answer = await park($, 'run 1')
  await w.clock.settle()
  expect(w.asks).toEqual([{ question: t('en', 'ask.where', { n: 1 }), options: [t('en', 'ask.thisSession'), t('en', 'ask.newSession')] }])
  expect(JSON.stringify(w.asks)).not.toContain('secreto')
  expect(w.events().map(e => e.type)).toEqual(['add', 'run', 'in-box'])
  expect(w.events()[1]).toMatchObject({ id: `${w.writer()}:0`, target: 's1' })
  expect(w.fills).toEqual(['secreto del dueño'])
  expect(answer.text).toBe(t('en', 'queued', { n: 1 }))
})

test('run 1 hacia una sesión nueva copia el texto y no escribe run', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'idea para otra sesión')
  w.answers.push(t('en', 'ask.newSession'))
  const answer = await park($, 'run 1')
  expect(w.copies).toEqual(['idea para otra sesión'])
  expect(w.events().map(e => e.type)).toEqual(['add'])
  expect(answer.text).toBe(t('en', 'copiedForNew', { n: 1 }))
  expect(w.logs.at(-1)).toBe(row('en', 1, 'idea para otra sesión'))
  expect(answer.text).not.toContain('idea')
})

test('run 1 hacia otra sesión viva pregunta cuál por su nombre y manda el run a esa; esta no recibe nada', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Bloque Cobros')
  liveSession(w, 's3', 'Sin latido', -100_000)
  liveSession(w, 's4', 'Más reciente', 900)
  await start($)
  await park($, 'uno')
  w.answers.push(t('en', 'ask.otherOpen'), 'Bloque Cobros')
  const answer = await park($, 'run 1')
  expect(w.asks[0]?.options).toEqual([t('en', 'ask.thisSession'), t('en', 'ask.otherOpen'), t('en', 'ask.newSession')])
  // con el latido más reciente primero, y sin la sesión que ya no late
  expect(w.asks[1]).toEqual({ question: t('en', 'ask.whichSession'), options: ['Bloque Cobros', 'Más reciente'] })
  expect(w.events().map(e => e.type)).toEqual(['add', 'run'])
  expect(w.events()[1]).toMatchObject({ id: `${w.writer()}:0`, target: 's2' })
  expect(w.fills).toEqual([])
  expect(answer.text).toBe(t('en', 'queued', { n: 1 }))
})

test('E1: con una sola otra sesión abierta pide confirmar con su nombre; Cancelar o cerrar no escribe nada, Sí manda el run a esa', { options: { language: 'es' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Bloque Cobros')
  await start($)
  await park($, 'uno')
  const before = w.log()
  w.answers.push(t('es', 'ask.otherOpen'), t('es', 'ask.cancel'))
  expect((await park($, 'run 1')).text).toBe(MESSAGES.es['cmd.help'])
  expect(w.asks[1]).toEqual({ question: t('es', 'ask.confirmSession', { n: 1, session: 'Bloque Cobros' }), options: [t('es', 'ask.yes'), t('es', 'ask.cancel')] })
  w.answers.push(t('es', 'ask.otherOpen'), null)
  expect((await park($, 'run 1')).text).toBe(MESSAGES.es['cmd.help'])
  expect(w.log()).toBe(before)
  // la pregunta no lleva el texto del elemento
  expect(JSON.stringify(w.asks)).not.toContain('uno')
  w.answers.push(t('es', 'ask.otherOpen'), t('es', 'ask.yes'))
  expect((await park($, 'run 1')).text).toBe(t('es', 'queued', { n: 1 }))
  expect(w.events()[1]).toMatchObject({ type: 'run', target: 's2' })
})

test('con una sesión relacionada viva y distinta, es la primera opción y recibe el run', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Origen')
  writeExt(w, [{ type: 'add', id: 'x-ext:0', text: 'uno', related: { session: 's2', name: 'Origen', account: 'default' } }])
  await start($)
  w.answers.push(t('en', 'ask.related', { session: 'Origen' }))
  await park($, 'run 1')
  expect(w.asks[0]?.options).toEqual([
    t('en', 'ask.related', { session: 'Origen' }), t('en', 'ask.thisSession'), t('en', 'ask.otherOpen'), t('en', 'ask.newSession')
  ])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'run', id: 'x-ext:0', target: 's2' })])
})

test('el nombre (o el id) escrito en Other elige la sesión; otro texto responde sessionNotFound (D3) y no escribe', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Bloque Cobros')
  liveSession(w, 's4', 'Otra más')
  await start($)
  await park($, 'uno')
  w.answers.push(t('en', 'ask.otherOpen'), 's2')
  await park($, 'run 1')
  expect(w.events()[1]).toMatchObject({ type: 'run', target: 's2' })
  const before = w.log()
  w.answers.push(t('en', 'ask.otherOpen'), 'nadie')
  expect((await park($, 'run 1')).text).toBe(t('en', 'sessionNotFound', { n: 1 }))
  expect(w.log()).toBe(before)
})

test('run sin número ofrece los elementos por su número, sin el texto; lo escrito en Other es un número', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  for (const text of ['uno', 'dos', 'tres', 'cuatro', 'cinco']) await park($, text)
  w.answers.push('#5', t('en', 'ask.newSession'))
  const answer = await park($, 'run')
  expect(w.asks[0]).toEqual({ question: t('en', 'ask.whichItem'), options: ['#1', '#2', '#3', '#4'] })
  expect(w.asks[1]?.question).toBe(t('en', 'ask.where', { n: 5 }))
  expect(w.copies).toEqual(['cinco'])
  expect(answer.text).toBe(t('en', 'copiedForNew', { n: 5 }))
})

test('si el dueño cierra el diálogo no se escribe nada y responde la ayuda', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Otra')
  liveSession(w, 's4', 'Otra más')
  await start($)
  await park($, 'uno')
  const before = w.log()
  w.answers.push(null)
  expect((await park($, 'run 1')).text).toBe(MESSAGES.en['cmd.help'])
  w.answers.push(t('en', 'ask.otherOpen'), null)
  expect((await park($, 'run 1')).text).toBe(MESSAGES.en['cmd.help'])
  expect(w.log()).toBe(before)
  expect(w.copies).toEqual([])
})

test('now N solo vale sobre un elemento en espera; sobre uno pendiente responde notFound y no escribe', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  const before = w.log()
  expect((await park($, 'now 1')).text).toBe(t('en', 'notFound', { n: 1 }))
  expect(w.log()).toBe(before)
  // en espera de esta sesión, que sigue con trabajo en segundo plano: now lo suelta y se entrega
  await leaveInBackground($, w)
  w.answers.push(t('en', 'ask.thisSession'))
  await park($, 'run 1')
  await w.clock.settle()
  expect(w.fills).toEqual([])
  const logged = w.logs.length
  const answer = await park($, 'now 1')
  await w.clock.settle()
  expect(answer.text).toBe(t('en', 'nowSet', { n: 1 }))
  expect(w.logs.slice(logged)).toEqual([row('en', 1, 'uno')])
  expect(types(w)).toEqual(['add', 'run', 'now', 'in-box'].map(type => `${type} ${w.writer()}:0`))
  expect(w.fills).toEqual(['uno'])
})

test('cancel N devuelve a pendiente un elemento en la caja; sobre uno pendiente responde notFound', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await w.clock.advance(POLL)
  expect(types(w)).toEqual(['in-box x-ext:0'])
  const answer = await park($, 'cancel 1')
  expect(answer.text).toBe(t('en', 'cancelled', { n: 1 }))
  expect(types(w)).toEqual(['in-box x-ext:0', 'cancel x-ext:0'])
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'uno', t('en', 'status.pending'))])
  const before = w.log()
  expect((await park($, 'cancel 1')).text).toBe(t('en', 'notFound', { n: 1 }))
  expect(w.log()).toBe(before)
})

test('un run que no se pudo guardar cuenta para la siguiente entrega y se guarda después', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  w.writes.log = 'EBUSY: resource busy'
  w.answers.push(t('en', 'ask.thisSession'))
  const answer = await park($, 'run 1')
  await w.clock.settle()
  expect(answer.text).toBe(t('en', 'queued', { n: 1 }))
  expect(w.fills).toEqual(['uno'])
  delete w.writes.log
  await w.clock.advance(POLL)
  expect(types(w)).toEqual(['add', 'run', 'in-box'].map(type => `${type} ${w.writer()}:0`))
  expect(w.fills).toEqual(['uno'])
})

test('en modo send, run hacia esta sesión libre termina enviado y sin cancel', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  w.answers.push(t('en', 'ask.thisSession'))
  const answer = await park($, 'run 1')
  await w.clock.settle()
  expect(answer.text).toBe(t('en', 'queued', { n: 1 }))
  expect(types(w)).toEqual(['add', 'run', 'sent'].map(type => `${type} ${w.writer()}:0`))
  expect(w.prompts.map(p => p.text)).toEqual(['uno'])
})

test('en modo send, now sobre un elemento en espera termina enviado y sin cancel', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  await leaveInBackground($, w)
  w.answers.push(t('en', 'ask.thisSession'))
  await park($, 'run 1')
  await w.clock.settle()
  expect(w.prompts).toEqual([])
  expect((await park($, 'now 1')).text).toBe(t('en', 'nowSet', { n: 1 }))
  await w.clock.settle()
  expect(types(w)).toEqual(['add', 'run', 'now', 'sent'].map(type => `${type} ${w.writer()}:0`))
})

test('cancel sobre un elemento en espera lo devuelve a pendiente', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  await leaveInBackground($, w)
  expect((await park($, 'cancel 1')).text).toBe(t('en', 'cancelled', { n: 1 }))
  expect(types(w)).toEqual(['cancel x-ext:0'])
})

test('una copia que falla lo dice con su motivo, no la ayuda', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  w.copy.fails = 'no-clipboard'
  await start($)
  await park($, 'idea')
  w.answers.push(t('en', 'ask.newSession'))
  const answer = await park($, 'run 1')
  expect(answer.text).toBe(t('en', 'copyFailed', { n: 1, reason: 'no-clipboard' }))
  expect(answer.text).not.toContain('idea')
})

test('dos sesiones con el mismo nombre se distinguen por su id; un prefijo ambiguo o un texto vacío no eligen (sessionNotFound)', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 'ab12', 'Cobros')
  liveSession(w, 'ab34', 'Cobros')
  await start($)
  await park($, 'uno')
  w.answers.push(t('en', 'ask.otherOpen'), 'Cobros (ab34)')
  await park($, 'run 1')
  expect(w.asks[1]?.options).toEqual(['Cobros (ab12)', 'Cobros (ab34)'])
  expect(w.events()[1]).toMatchObject({ type: 'run', target: 'ab34' })
  const before = w.log()
  for (const typed of ['Cobros', 'ab', '  ', 'zz']) {
    w.answers.push(t('en', 'ask.otherOpen'), typed)
    expect((await park($, 'run 1')).text).toBe(t('en', 'sessionNotFound', { n: 1 }))
  }
  expect(w.log()).toBe(before)
  w.answers.push(t('en', 'ask.otherOpen'), 'ab12')
  await park($, 'run 1')
  expect(w.events().at(-1)).toMatchObject({ type: 'run', target: 'ab12' })
})

test('si el elemento se quita mientras se contesta a dónde va, responde notFound y no escribe run', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await park($, 'uno')
  // el dueño contesta; justo antes, otro escritor quita el elemento
  w.answers.push(t('en', 'ask.thisSession'))
  w.onAsk.run = () => w.files.set(`${WS}/log/x-ext.jsonl`, JSON.stringify({ v: 1, w: 'x-ext', n: 0, at: 5_000, type: 'remove', id: `${w.writer()}:0` }) + '\n')
  const before = w.events().length
  expect((await park($, 'run 1')).text).toBe(t('en', 'notFound', { n: 1 }))
  expect(w.events().length).toBe(before)
})

// ── Los números van con la última lista (R30) ──────────────────────────────────

const abc = [
  { type: 'add', id: 'x-ext:0', text: 'a' },
  { type: 'add', id: 'x-ext:1', text: 'b\nsegunda línea' },
  { type: 'add', id: 'x-ext:2', text: 'c\nmás' },
  { type: 'run', id: 'x-ext:1', target: 's2' },
  { type: 'in-box', id: 'x-ext:1', session: 's2' }
]

test('R30: tras una lista, si otro escritor envió el #2, rm 2 no toca nada (ni el #3); up 3 y rm 3 van al suyo y se confirman en ui.log', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Otra')
  writeExt(w, abc)
  await start($)
  await park($, 'list')
  writeExt(w, [...abc, { type: 'sent', id: 'x-ext:1', session: 's2', text: 'b' }])
  expect((await park($, 'rm 2')).text).toBe(t('en', 'notFound', { n: 2 }))
  expect(w.events()).toEqual([])
  const logged = w.logs.length
  // up 3: el #3 de la lista sube un lugar en la pila de ahora
  expect((await park($, 'up 3')).text).toBe(t('en', 'moved', { n: 3 }))
  expect((await park($, 'rm 3')).text).toBe(t('en', 'removed', { n: 3 }))
  expect(types(w)).toEqual(['move x-ext:2', 'remove x-ext:2'])
  expect(w.events()[0]).toMatchObject({ before: 'x-ext:0' })
  // la confirmación, con la primera línea, solo en ui.log (que el modelo no lee)
  expect(w.logs.slice(logged)).toEqual([row('en', 3, 'c')])
})

test('R30: run, now, cancel y edit van con la última lista; si el elemento ya no está en un estado que aceptan responden notFound sin escribir; si lo hacen, confirman su primera línea', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Otra')
  const pile = [
    { type: 'add', id: 'x-ext:0', text: 'uno\ndetalle' },
    { type: 'add', id: 'x-ext:1', text: 'dos' },
    { type: 'add', id: 'x-ext:2', text: 'tres' }
  ]
  writeExt(w, pile)
  await start($)
  await park($, 'list')
  // otro escritor manda el #2 a la caja de s2 y quita el #1
  writeExt(w, [...pile, { type: 'run', id: 'x-ext:1', target: 's2' }, { type: 'in-box', id: 'x-ext:1', session: 's2' }, { type: 'remove', id: 'x-ext:0' }])
  const logged = w.logs.length
  expect((await park($, 'run 2')).text).toBe(t('en', 'notFound', { n: 2 }))
  expect((await park($, 'now 2')).text).toBe(t('en', 'notFound', { n: 2 }))
  expect((await park($, 'edit 1 otro texto')).text).toBe(t('en', 'notFound', { n: 1 }))
  expect((await park($, 'now 3')).text).toBe(t('en', 'notFound', { n: 3 }))
  expect(w.asks).toEqual([])
  expect(w.events()).toEqual([])
  expect(w.logs.slice(logged)).toEqual([])
  expect((await park($, 'cancel 2')).text).toBe(t('en', 'cancelled', { n: 2 }))
  expect((await park($, 'edit 2 dos corregido')).text).toBe(t('en', 'edited', { n: 2 }))
  w.answers.push(t('en', 'ask.thisSession'))
  expect((await park($, 'run 3')).text).toBe(t('en', 'queued', { n: 3 }))
  expect(w.asks[0]?.question).toBe(t('en', 'ask.where', { n: 3 }))
  expect(types(w).slice(0, 3)).toEqual(['cancel x-ext:1', 'edit x-ext:1', 'run x-ext:2'])
  expect(w.logs.slice(logged)).toEqual([row('en', 2, 'dos'), row('en', 2, 'dos'), row('en', 3, 'tres')])
})

test('R30: run sin número ofrece los números de la última lista que se pueden ejecutar', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const pile = ['a', 'b', 'c', 'd'].map((text, i) => ({ type: 'add', id: `x-ext:${i}`, text }))
  writeExt(w, pile)
  await start($)
  await park($, 'list')
  // otro escritor quita el #1 y agrega uno que esta lista no mostró
  writeExt(w, [...pile, { type: 'remove', id: 'x-ext:0' }, { type: 'add', id: 'x-ext:9', text: 'nuevo' }])
  w.answers.push('#4', t('en', 'ask.newSession'))
  await park($, 'run')
  expect(w.asks[0]).toEqual({ question: t('en', 'ask.whichItem'), options: ['#2', '#3', '#4'] })
  expect(w.copies).toEqual(['d'])
})

test('R30: lo que se aparca tras una lista sigue esa numeración: su número es suyo aunque otro escritor haya agregado antes', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const pile = [{ type: 'add', id: 'x-ext:0', text: 'a' }, { type: 'add', id: 'x-ext:1', text: 'b' }]
  writeExt(w, pile)
  await start($)
  await park($, 'list')
  writeExt(w, [...pile, { type: 'add', id: 'x-ext:2', text: 'y' }])
  expect((await park($, 'x')).text).toBe(t('en', 'added', { n: 3 }))
  const own = w.events()[0]?.id
  expect((await park($, 'rm 3')).text).toBe(t('en', 'removed', { n: 3 }))
  expect(w.events().at(-1)).toMatchObject({ type: 'remove', id: own })
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'a'), row('en', 2, 'b'), row('en', 3, 'y')])
})

test('R30: sin lista mostrada en esta sesión (tras /clear) los números van con la pila de ahora', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const pile = ['a', 'b', 'c'].map((text, i) => ({ type: 'add', id: `x-ext:${i}`, text }))
  writeExt(w, pile)
  await start($)
  await park($, 'list')
  writeExt(w, [...pile, { type: 'remove', id: 'x-ext:0' }])
  w.session.id = 's2'
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  expect((await park($, 'rm 1')).text).toBe(t('en', 'removed', { n: 1 }))
  expect(w.log('s2')).toContain('"id":"x-ext:1"')
})

// ── Un escritor por proceso (R31) ──────────────────────────────────────────────

test('R31: el escritor es de este proceso: otro proceso de la misma sesión tiene su archivo, nada se pisa y la pila ve los dos', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const OTHER = `${WS}/log/s-s1-zzzzzzzz.jsonl`
  const other = JSON.stringify({ v: 1, w: 's-s1-zzzzzzzz', n: 0, at: 500, type: 'add', id: 's-s1-zzzzzzzz:0', text: 'del otro proceso' }) + '\n'
  w.files.set(OTHER, other)
  await start($)
  await park($, 'de este proceso')
  const first = w.writer()
  expect(first).toMatch(/^s-s1-[a-z0-9]{8}$/)
  expect(first).not.toBe('s-s1-zzzzzzzz')
  expect(w.events()).toEqual([expect.objectContaining({ type: 'add', id: `${first}:0`, w: first, text: 'de este proceso' })])
  // el registro de la sesión sigue con su id: es el destino de las entregas
  expect(w.record()).toMatchObject({ id: 's1' })
  // al volver a abrirse (recarga del mod) es otro escritor, con su propio archivo
  const mine = w.log()
  await w.clock.advance(1)
  await start($)
  await park($, 'tras recargar')
  expect(w.writer()).not.toBe(first)
  expect(w.files.get(`${WS}/log/${first}.jsonl`)).toBe(mine)
  expect(w.files.get(OTHER)).toBe(other)
  await park($, 'list')
  expect(lastRows(w.logs)).toEqual([row('en', 1, 'del otro proceso'), row('en', 2, 'de este proceso'), row('en', 3, 'tras recargar')])
})

// ── Casos menores de la revisión final (C1, C3, C4, C5) ────────────────────────

test('C1: mientras está abierta, la sesión no se da por cerrada aunque su registro sea viejo: lo que espera para ella se entrega', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  // su latido no se pudo escribir en mucho tiempo (por ejemplo, tras suspender el equipo)
  w.files.set(`${WS}/sessions/s1.json`, JSON.stringify({ ...w.record(), beat: -100_000 }))
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(w.events()).toEqual([expect.objectContaining({ type: 'in-box', id: 'x-ext:0' })])
})

test('C3: si empieza un turno, o termina uno cortado, mientras se mira la caja, no la llena en esa vuelta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno']))
  await start($)
  // un turno que empieza y se corta con Esc mientras el mod lee la caja
  w.during.read = async () => {
    w.during.read = undefined
    await turnStart($)
    await turnComplete($, 'aborted')
  }
  await w.clock.advance(POLL)
  expect(w.fills).toEqual([])
  // un turno normal: al terminar mira la caja, y justo entonces empieza otro
  w.during.read = async () => {
    w.during.read = undefined
    await turnStart($)
  }
  await turnStart($)
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual([])
  expect(w.events()).toEqual([])
  await turnComplete($)
  await w.clock.settle()
  expect(w.fills).toEqual(['uno'])
})

test('C3: con delivery send, si empieza un turno mientras se listan los comandos, no corre el /comando en esa vuelta', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['/compact keep the tests']))
  await start($)
  w.during.list = async () => {
    w.during.list = undefined
    await turnStart($)
  }
  await w.clock.advance(POLL)
  expect(w.runs).toEqual([])
  expect(w.events()).toEqual([])
  await turnComplete($)
  await w.clock.settle()
  expect(w.runs).toEqual([expect.objectContaining({ command: 'compact', args: 'keep the tests' })])
})

test('C4: cancelar el elemento que está en la caja de esta sesión la vacía si tiene justo su texto; si el dueño lo cambió, no la toca', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno\ndos']))
  await start($)
  await w.clock.advance(POLL)
  expect(w.box.text).toBe('uno\ndos')
  expect((await park($, 'cancel 1')).text).toBe(t('en', 'cancelled', { n: 1 }))
  expect(w.box.text).toBe('')
  expect(w.fillModes).toEqual(['append', 'replace'])
  // otra vez en la caja; el dueño le agrega algo y luego cancela
  w.answers.push(t('en', 'ask.thisSession'))
  await park($, 'run 1')
  await w.clock.settle()
  expect(w.box.text).toBe('uno\ndos')
  w.box.text = 'uno\ndos y tres'
  expect((await park($, 'cancel 1')).text).toBe(t('en', 'cancelled', { n: 1 }))
  expect(w.box.text).toBe('uno\ndos y tres')
  expect(w.fillModes).toEqual(['append', 'replace', 'append'])
})

test('C4: cancelar un elemento que está en la caja de otra sesión no toca la caja de esta', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  liveSession(w, 's2', 'Otra')
  writeExt(w, [...waitingFor(['uno'], 's2'), { type: 'in-box', id: 'x-ext:0', session: 's2' }])
  await start($)
  w.box.text = 'uno'
  expect((await park($, 'cancel 1')).text).toBe(t('en', 'cancelled', { n: 1 }))
  expect(w.box.text).toBe('uno')
  expect(w.fills).toEqual([])
})

test('C5: tras /clear la sesión nueva vuelve a fijar la línea de estado aunque diga lo mismo', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await w.clock.advance(POLL)
  expect(w.statuses).toEqual([t('en', 'statusLine', { count: 0, waiting: 0 })])
  w.session.id = 's2'
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  await w.clock.advance(POLL)
  expect(w.statuses).toEqual([t('en', 'statusLine', { count: 0, waiting: 0 }), t('en', 'statusLine', { count: 0, waiting: 0 })])
})

// ── D3 (D2 se prueba en el núcleo: el motor quita la causa `unanswered` que escribe un hook de prueba) ──

test('D3: run sin número con elementos que no se pueden ejecutar responde nothingToRun; con la pila vacía, listEmpty', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  await start($)
  expect((await park($, 'run')).text).toBe(t('en', 'listEmpty'))
  liveSession(w, 's2', 'Otra')
  writeExt(w, [...waitingFor(['uno'], 's2'), { type: 'in-box', id: 'x-ext:0', session: 's2' }])
  expect((await park($, 'run')).text).toBe(t('en', 'nothingToRun'))
  expect(w.asks).toEqual([])
})

test('R30: tras una lista, los avisos de entrega dicen el número de esa lista, y ese número es el que toman los comandos', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on)
  const pile = [{ type: 'add', id: 'x-ext:0', text: 'a' }, { type: 'add', id: 'x-ext:1', text: 'b' }]
  writeExt(w, pile)
  await start($)
  await park($, 'list')
  // otro escritor pone uno nuevo arriba y manda el #2 de la lista a esta sesión
  writeExt(w, [...pile, { type: 'add', id: 'x-ext:2', text: 'x' }, { type: 'move', id: 'x-ext:2', before: 'x-ext:0' }, { type: 'run', id: 'x-ext:1', target: 's1' }])
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['b'])
  expect(w.toasts).toEqual([t('en', 'toast.inBox', { n: 2 })])
  expect((await park($, 'cancel 2')).text).toBe(t('en', 'cancelled', { n: 2 }))
  expect(types(w)).toEqual(['in-box x-ext:1', 'cancel x-ext:1'])
  // uno que la lista no mostró toma el número que sigue
  writeExt(w, [...pile, { type: 'add', id: 'x-ext:2', text: 'x' }, { type: 'move', id: 'x-ext:2', before: 'x-ext:0' }, { type: 'run', id: 'x-ext:1', target: 's1' }, { type: 'run', id: 'x-ext:2', target: 's1' }])
  await w.clock.advance(POLL)
  // el '' es la caja que vació el cancel (C4)
  expect(w.fills).toEqual(['b', '', 'x'])
  expect(w.toasts.at(-1)).toBe(t('en', 'toast.inBox', { n: 3 }))
  expect((await park($, 'cancel 3')).text).toBe(t('en', 'cancelled', { n: 3 }))
  expect(types(w).at(-1)).toBe('cancel x-ext:2')
})

// W11: el nombre de la sesión sigue al título de su pestaña, que sale del final de su conversación
const TRANSCRIPT = String.raw`C:\Users\tester\.claude\projects\demo\s1.jsonl`
const TRANSCRIPT_KEY = 'C:/Users/tester/.claude/projects/demo/s1.jsonl'
const customRow = (title: string) => JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: 's1' })
const aiRow = (title: string) => JSON.stringify({ type: 'ai-title', aiTitle: title, sessionId: 's1' })
const chatRow = (text: string) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, sessionId: 's1' })
const rows = (...lines: string[]) => lines.join('\n') + '\n'

test('W11: el nombre es el último custom-title aunque venga un ai-title después; lo aparcado lo lleva y un prompt no lo cambia', async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'This session is being continued from a previous conversation', toolUses: [] }]
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, rows(customRow('viejo'), chatRow('hola'), customRow('Estado del proyecto'), aiRow('Revisión del backlog')))
  await start($)
  expect(w.record().name).toBe('Estado del proyecto')
  await park($, 'idea')
  expect(w.log()).toContain('"related":{"session":"s1","name":"Estado del proyecto","account":"default"}')
  await $.prompt.submit({ text: 'otra cosa', wait: false, origin: { kind: 'composer' } })
  expect(w.record().name).toBe('Estado del proyecto')
})

test('W11: con título, la primera línea del primer prompt del dueño queda de respaldo y no cambia el nombre', async ($, on) => {
  const w = world(on)
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, rows(aiRow('Título de la pestaña')))
  await start($)
  expect(w.record().name).toBe('Título de la pestaña')
  await $.prompt.submit({ text: 'arreglar el login', wait: false, origin: { kind: 'composer' } })
  expect(w.record().name).toBe('Título de la pestaña')
})

test('W11: sin custom-title, el último ai-title; sin títulos, sin conversación o sin su archivo, la primera línea del dueño', async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'arreglar el login', toolUses: [] }]
  // una sesión que no guarda conversación en esta máquina
  await start($)
  expect(w.record().name).toBe('arreglar el login')
  // una sesión nueva: su conversación todavía no existe
  w.session.transcriptPath = TRANSCRIPT
  await start($)
  expect(w.record().name).toBe('arreglar el login')
  w.files.set(TRANSCRIPT_KEY, rows(chatRow('arreglar el login')))
  await start($)
  expect(w.record().name).toBe('arreglar el login')
  w.files.set(TRANSCRIPT_KEY, rows(aiRow('Uno'), chatRow('x'), aiRow('Login roto')))
  await start($)
  expect(w.record().name).toBe('Login roto')
})

test('W11: el latido vuelve a leer el título como mucho cada 30 s; si la lectura falla o el final ya no trae título, el nombre se queda', async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'primera línea', toolUses: [] }]
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, rows(aiRow('Primero')))
  const readsOf = () => w.reads.files.filter(file => file === TRANSCRIPT_KEY).length
  await start($)
  expect(w.record().name).toBe('Primero')
  expect(readsOf()).toBe(1)
  w.files.set(TRANSCRIPT_KEY, rows(aiRow('Primero'), aiRow('Segundo')))
  // cinco latidos y un turno: todavía no
  await w.clock.advance(25_000)
  await turnStart($)
  await turnComplete($)
  expect(readsOf()).toBe(1)
  expect(w.record().name).toBe('Primero')
  // a los 30 s de la lectura anterior
  await w.clock.advance(5_000)
  expect(readsOf()).toBe(2)
  expect(w.record().name).toBe('Segundo')
  // una lectura que falla deja el nombre, sin romper el latido
  w.reads.deny.add(TRANSCRIPT_KEY)
  w.files.set(TRANSCRIPT_KEY, rows(aiRow('Tercero')))
  await w.clock.advance(30_000)
  expect(readsOf()).toBe(3)
  expect(w.record()).toMatchObject({ name: 'Segundo', beat: 61_000 })
  // un final sin títulos (la conversación siguió) tampoco lo cambia
  w.reads.deny.clear()
  w.files.set(TRANSCRIPT_KEY, rows(chatRow('mucho trabajo')))
  await w.clock.advance(30_000)
  expect(readsOf()).toBe(4)
  expect(w.record().name).toBe('Segundo')
})

/** `n` filas de conversación de `bytes` bytes cada una (con su salto de línea), para alejar un título del final. */
const filler = (n: number, bytes: number) => Array.from({ length: n }, () => chatRow('x'.repeat(bytes - 1 - chatRow('').length))).join('\n') + '\n'
const sizeOf = (w: World) => new TextEncoder().encode(w.files.get(TRANSCRIPT_KEY) ?? '').length
const transcriptRanges = (w: World) => w.reads.ranges.filter(range => range.path === TRANSCRIPT_KEY)

test("W11': al abrir, un título a unos 200 KiB del final se encuentra yendo hacia atrás por ventanas; la lectura de cada 30 s es un solo final de 64 KiB", async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'This session is being continued from a previous conversation', toolUses: [] }]
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, filler(30, 4_096) + rows(customRow('Estado del proyecto'), aiRow('Revisión')) + filler(50, 4_096))
  const size = sizeOf(w)
  await start($)
  expect(w.record().name).toBe('Estado del proyecto')
  // ventanas de 64 KiB que retroceden 60 KiB cada una: la cuarta llega al título
  const atOpen = transcriptRanges(w)
  expect(atOpen.map(range => range.offset)).toEqual([0, 1, 2, 3].map(i => size - 65_536 - i * 61_440))
  expect(atOpen.every(range => range.length === 65_536)).toBe(true)
  await w.clock.advance(30_000)
  expect(transcriptRanges(w).slice(atOpen.length)).toEqual([{ path: TRANSCRIPT_KEY, offset: size - 65_536, length: 65_536 }])
  expect(w.record().name).toBe('Estado del proyecto')
})

test("W11': si la primera ventana con título solo trae el automático, mira una más: el custom-title escrito justo antes gana", async ($, on) => {
  const w = world(on)
  w.session.transcriptPath = TRANSCRIPT
  const ai = aiRow('Auto title')
  // el ai-title empieza justo donde empieza la última ventana; su custom-title queda antes del borde
  w.files.set(TRANSCRIPT_KEY, rows(chatRow('inicio'), customRow('Owner title'), ai) + filler(1, 65_536 - ai.length - 1))
  const size = sizeOf(w)
  expect(w.files.get(TRANSCRIPT_KEY)?.slice(size - 65_536).startsWith(ai)).toBe(true)
  await start($)
  expect(w.record().name).toBe('Owner title')
})

test("W11': en la ventana de más atrás, un ai-title más viejo no reemplaza al más cercano al final", async ($, on) => {
  const w = world(on)
  w.session.transcriptPath = TRANSCRIPT
  // el nuevo, en la última ventana pero fuera del solape; el viejo, solo en la anterior
  w.files.set(TRANSCRIPT_KEY, rows(chatRow('inicio'), aiRow('Old title')) + filler(20, 4_096) + rows(aiRow('New title')) + filler(1, 2_000))
  await start($)
  expect(w.record().name).toBe('New title')
  expect(transcriptRanges(w)).toHaveLength(2)
})

test("W11': una fila de título cortada por el borde de una ventana se lee entera en la anterior (las ventanas se solapan)", async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'primera línea', toolUses: [] }]
  w.session.transcriptPath = TRANSCRIPT
  const ai = aiRow('Cut title')
  // el borde de la última ventana cae a la mitad del ai-title
  const half = Math.floor(ai.length / 2)
  w.files.set(TRANSCRIPT_KEY, rows(chatRow('inicio'), ai) + filler(1, 65_536 - (ai.length - half) - 1))
  const size = sizeOf(w)
  expect(w.files.get(TRANSCRIPT_KEY)?.slice(size - 65_536).startsWith(ai.slice(half))).toBe(true)
  await start($)
  expect(w.record().name).toBe('Cut title')
})

test("W11': sin títulos en el último MiB queda la primera línea, sin leer más allá de 1 MiB (16 lecturas como mucho)", async ($, on) => {
  const w = world(on)
  w.session.messages = [{ role: 'user', text: 'primera línea', toolUses: [] }]
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, rows(customRow('Muy vieja')) + filler(300, 4_096))
  const size = sizeOf(w)
  await start($)
  expect(w.record().name).toBe('primera línea')
  const ranges = transcriptRanges(w)
  expect(ranges.length).toBe(16)
  expect(ranges.every(range => (range.offset ?? 0) >= size - 1_048_576)).toBe(true)
  expect(ranges.reduce((sum, range) => sum + (range.length ?? 0), 0)).toBe(1_048_576)
})

test('W11: tras /clear la sesión nueva toma el título de su propia conversación, no el de la anterior', async ($, on) => {
  const w = world(on)
  w.session.transcriptPath = TRANSCRIPT
  w.files.set(TRANSCRIPT_KEY, rows(customRow('Sesión vieja')))
  await start($)
  expect(w.record('s1').name).toBe('Sesión vieja')
  w.session.id = 's2'
  w.session.transcriptPath = String.raw`C:\Users\tester\.claude\projects\demo\s2.jsonl`
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  expect(w.record('s1')).toMatchObject({ name: 'Sesión vieja', beat: 0 })
  expect(w.record('s2').name).toBe('')
  w.files.set('C:/Users/tester/.claude/projects/demo/s2.jsonl', rows(aiRow('Sesión nueva')))
  await w.clock.advance(30_000)
  expect(w.record('s2').name).toBe('Sesión nueva')
  expect(w.record('s1').name).toBe('Sesión vieja')
})

// W10: la ventana abre una terminal con `PARK_HANDOFF=<token>` y deja el elemento esperando a `handoff:<token>`
/** Los `run` que escribió el mod en cualquiera de sus registros (uno por proceso y apertura de sesión). */
const ownRuns = (w: World) => [...w.files.entries()]
  .filter(([file]) => file.startsWith(`${WS}/log/s-`))
  .flatMap(([, text]) => text.split('\n').filter(Boolean).map(line => JSON.parse(line)))
  .filter(event => event.type === 'run')
  .map(event => `${event.id} → ${event.target}`)

test('W10: al arrancar con PARK_HANDOFF, lo que espera a handoff:<token> pasa a esta sesión y llega a su caja; lo de otro token no se toca', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  writeExt(w, [
    { type: 'add', id: 'x-ext:0', text: 'uno' },
    { type: 'add', id: 'x-ext:1', text: 'de otra terminal' },
    { type: 'add', id: 'x-ext:2', text: 'pendiente' },
    { type: 'run', id: 'x-ext:0', target: 'handoff:tok123' },
    { type: 'run', id: 'x-ext:1', target: 'handoff:otro' }
  ])
  await start($)
  expect(ownRuns(w)).toEqual(['x-ext:0 → s1'])
  expect(w.kv.get('handoff-claimed:tok123')).toBe(1_000)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
  expect(types(w)).toEqual(['run x-ext:0', 'in-box x-ext:0'])
  expect(w.toasts).toEqual([t('en', 'toast.inBox', { n: 1 })])
  expect(w.prompts).toEqual([])
})

test('W10: sin PARK_HANDOFF no toma nada: lo que espera a una terminal no llega a esta sesión', async ($, on) => {
  const w = world(on)
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual([])
  expect(w.fills).toEqual([])
})

test('W10: con delivery send, lo tomado se envía como cualquier entrega', { options: { language: 'en', delivery: 'send' } }, async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  await w.clock.advance(POLL)
  expect(w.prompts).toEqual([{ text: 'uno', origin: expect.objectContaining({ kind: 'plugin', asUser: true }) }])
  expect(types(w)).toEqual(['run x-ext:0', 'sent x-ext:0'])
})

test('W10: un token que ya consta como tomado (otra carga del mod, el proceso que heredó la variable) no se vuelve a tomar', async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' }, { 'handoff-claimed:tok123': 500 })
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual([])
  expect(w.fills).toEqual([])
})

test('W10: sin $.store el token se toma igual, y otro session.start del mismo proceso no lo vuelve a tomar', async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' }, 'fails')
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  expect(ownRuns(w)).toEqual(['x-ext:0 → s1'])
  // otro elemento hacia el mismo token (la ventana nunca lo hace: muestra que el token ya se gastó)
  writeExt(w, waitingFor(['uno', 'dos'], 'handoff:tok123'))
  await start($)
  expect(ownRuns(w)).toEqual(['x-ext:0 → s1'])
})

test('W10: si al arrancar no se puede guardar, /park se registra igual y la sesión que sigue tras /clear lo toma', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  w.writes.log = 'EBUSY: resource busy'
  await start($)
  expect(w.commands).toHaveLength(1)
  expect(ownRuns(w)).toEqual([])
  expect(w.kv.has('handoff-claimed:tok123')).toBe(false)
  delete w.writes.log
  w.session.id = 's2'
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  expect(ownRuns(w)).toEqual(['x-ext:0 → s2'])
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
})

test('W10: un elemento que la ventana escribe después del arranque se toma igual dentro de los 60 s; el token no se gasta mientras no se tomó nada', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  await start($)
  expect(w.kv.has('handoff-claimed:tok123')).toBe(false)
  // la ventana escribe 2 s después
  await w.clock.advance(POLL)
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual(['x-ext:0 → s1'])
  expect(w.kv.get('handoff-claimed:tok123')).toBe(5_000)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
})

test('W10: pasados 60 s desde que se abrió la sesión se deja de buscar lo que llegue con ese token', async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  await start($)
  await w.clock.advance(62_000)
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual([])
  expect(w.fills).toEqual([])
  expect(w.kv.has('handoff-claimed:tok123')).toBe(false)
})

test('M1: solo una sesión interactiva toma el handoff: sin la terminal entre sus superficies no escribe nada ni gasta el token, y lo toma cuando aparece', { options: { language: 'en' } }, async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  // Al arrancar la lista puede estar aún vacía (y siempre lo está en un `claude -p` que heredó la variable)
  w.session.surfaces = []
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual([])
  expect(w.kv.has('handoff-claimed:tok123')).toBe(false)
  expect(w.fills).toEqual([])
  w.session.surfaces = ['terminal']
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual(['x-ext:0 → s1'])
  expect(w.kv.get('handoff-claimed:tok123')).toBe(5_000)
  await w.clock.advance(POLL)
  expect(w.fills).toEqual(['uno'])
})

test('M1: una sesión que solo dibuja en otra superficie (sin la terminal) no toma el handoff', async ($, on) => {
  const w = world(on, { PARK_HANDOFF: 'tok123' })
  w.session.surfaces = ['vscode']
  writeExt(w, waitingFor(['uno'], 'handoff:tok123'))
  await start($)
  await w.clock.advance(POLL)
  expect(ownRuns(w)).toEqual([])
  expect(w.kv.has('handoff-claimed:tok123')).toBe(false)
  expect(w.fills).toEqual([])
})
