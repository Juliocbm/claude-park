// Park como mod de Claude Code: un solo hooks module que conecta el núcleo con `$`.
//
// - `/park` es un comando inmediato: corre al instante aunque Claude esté trabajando.
// - El modelo nunca lee un elemento: el `{ text }` de cada respuesta sale de una clave †
//   de i18n.js, la lista va a `$.ui.log` (que no llega al modelo) y los argumentos de
//   `/park` se borran del registro con `session.append`.
// - La pila vive en ~/.park/, un archivo por escritor (store.js).
import type { EngineInterface, Register } from 'claude-code'

import { backgroundTaskFrom, isEndedAgentStatus, isTerminalStatus, parseTaskNotifications } from '../src/core/background.js'
import { boxTookText, firstLine, matchesParked, pickDelivery } from '../src/core/delivery.js'
import { reduce, type Item } from '../src/core/events.js'
import { parseCommand } from '../src/core/parse.js'
import { accountLabel, BEAT_MS, isAlive, openSessions } from '../src/core/sessions.js'
import { createStore } from '../src/core/store.js'
import { titlesFromTranscript } from '../src/core/title.js'
import { initialTurn, onTurnComplete, onTurnStart, type TurnState } from '../src/core/turn.js'
import { resolveLanguage, t, type Lang } from '../src/core/i18n.js'
import { normalizeRoot, workspaceSlug } from '../src/core/workspace.js'

type Engine = EngineInterface
type Store = ReturnType<typeof createStore>
type SessionState = 'busy' | 'background' | 'idle'
type SessionRecord = { id: string; name: string; state: SessionState; beat: number }
// La longitud máxima del nombre de la sesión cuando sale del primer mensaje del dueño
const NAME_MAX = 40
// El título de la pestaña se busca en este final de la conversación (bytes), en el latido, como mucho
// cada `TITLE_EVERY_MS`: la conversación puede pesar decenas de MB
const TITLE_TAIL_BYTES = 65_536
const TITLE_EVERY_MS = 30_000
// W11': al abrir, si el final no trae título, se retrocede por ventanas de `TITLE_TAIL_BYTES` hasta
// `TITLE_DEEP_READS` lecturas (1 MiB). Se solapan `TITLE_OVERLAP_BYTES`: una fila que corta el borde
// de una ventana queda entera en la anterior
const TITLE_DEEP_READS = 16
const TITLE_OVERLAP_BYTES = 4_096
// W10: cuánto tiempo tras abrir la sesión se sigue buscando, en cada vuelta, lo que la ventana le manda
const HANDOFF_WINDOW_MS = 60_000
// Un bloque `<etiqueta>…</etiqueta>` al principio de una línea: lo que el motor o una extensión
// ponen en un mensaje del dueño (el registro de un comando, un recordatorio, `<browser_instruction>`)
const TAGGED_BLOCK = /^[ \t]*<([A-Za-z][\w:.-]*)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gm
// Lo que el dueño escribe: en la terminal, desde Remote Control, o desde un anfitrión del SDK como VS Code
const OWNER_ORIGINS = new Set(['composer', 'bridge', 'sdk'])
// Cada cuánto mira una sesión libre si le toca un elemento (ms)
const POLL_MS = 2_000
// Un elemento que empieza con `/`: el nombre del comando y lo que le sigue
const SLASH_COMMAND = /^\/(\S+)(?:\s+([\s\S]*))?$/
// Un texto que el motor tomaría por un comando: empieza con `/` tras los espacios
const isSlashText = (text: string) => text.trimStart().startsWith('/')

// El registro que deja `/park` en la conversación, que el modelo lee en su siguiente petición
const RECORD = /<command-name>\/(?:[\w-]+:)?park<\/command-name>/
// Hasta el último cierre: un texto que incluya `</command-args>` no deja ver lo que sigue
const ARGS = /<command-args>[\s\S]*<\/command-args>/
const EMPTY_ARGS = '<command-args></command-args>'
// Solo nombres de comandos, que no se traducen: los textos con palabras salen de `t`
const ARGUMENT_HINT = '<…> | list | run [N] | now N | cancel N | edit N <…> | rm N | up N | mv N M | -- <…>'

// Valores de la sesión, fijados en `session.start` (las Tareas 8 a 10 los usan)
export let settings: { delivery: 'box' | 'send'; language: 'auto' | Lang } = { delivery: 'box', language: 'auto' }
export let lang: Lang = 'en'
export let sessionId = ''
export let store: Store
// Nombre de la sesión, como el título de su pestaña (W11): el último título que puso el dueño
// (`/rename`), si no el automático, si no la primera línea de su primer mensaje
export let sessionName = ''
export let account = 'default'
// Estado de la sesión, que fijan los hooks de turno del lazo principal (R23)
export let busy = false
export let lastTurnNormal = true
// Las tareas que Claude dejó en segundo plano en esta sesión y aún no avisaron su fin. Solo en
// memoria: si el mod se recarga mientras corren, se olvidan.
const backgroundTasks = new Set<string>()
// Las de `backgroundTasks` que son agentes: `$.agent.list()` dice cuándo terminaron, si su aviso no llegó (R27)
const agentTasks = new Set<string>()

function applyTurn (turn: TurnState): void {
  busy = turn.busy
  lastTurnNormal = turn.lastTurnNormal
}
const currentTurn = (): TurnState => ({ busy, lastTurnNormal })

// Lo que `writeBeat` y `tryDeliver` necesitan de la sesión abierta. El motor no deja guardar `$`
// en una variable (como con `fs` en el almacén): se guardan cierres que lo llaman.
let host: {
  now: () => Promise<number>
  configDir: () => Promise<string | undefined>
  surface: () => Promise<string | null>
  readBox: () => Promise<{ text: string }>
  fillBox: (text: string) => Promise<{ isFilled: boolean; refusal?: string }>
  submit: (text: string) => Promise<{ drop?: string }>
  runCommand: (command: string, args: string) => Promise<unknown>
  commandNames: () => Promise<string[]>
  agents: () => Promise<{ id: string; status: string }[]>
  transcriptPath: () => Promise<string>
  fileSize: (path: string) => Promise<number>
  readRange: (path: string, offset: number, length: number) => Promise<string>
  toast: (text: string) => void
  status: (text: string) => void
  debug: (text: string) => void
} | undefined
let home = ''
let root = ''
let slug = ''
// El escritor de esta sesión en este proceso, `s-<sessionId>-<8 al azar>` (R31): dos procesos con la
// misma sesión (dos ventanas, una recarga) nunca escriben el mismo archivo. Las entregas siguen
// yendo a `sessionId`.
let writer = ''
let beatTimer: { cancel: () => void } | undefined
let pollTimer: { cancel: () => void } | undefined
// Después de `session.end` no se escribe otro latido (el último lleva `beat: 0`) ni se entrega nada
let closed = true
// Las escrituras del registro de la sesión van una tras otra, y el cierre es la última
let writes: Promise<void> = Promise.resolve()
// Las entregas van una tras otra; `queued` es la que espera su turno
let deliveries: Promise<void> = Promise.resolve()
let queued: Promise<void> | undefined
// Los elementos por los que ya se avisó que la caja tiene texto: un aviso mientras esperan
const warned = new Set<string>()
// Los eventos de la entrega que aún no se pudieron guardar, en orden. La pila se lee como si ya
// estuvieran (un elemento ya entregado no se vuelve a entregar) y se reintentan en cada vuelta.
const unsaved: { type: string; id: string; data: object; at: number; n: number }[] = []
// Ya se avisó del fallo en curso: un aviso hasta que se vuelva a guardar
let saveWarned = false
// La línea de estado mostrada: solo se vuelve a fijar cuando cambia
let shownStatus: string | undefined
// Lo que da el nombre de la sesión: los títulos vistos en su conversación (se quedan aunque el final
// que se lee ya no los traiga) y la primera línea del dueño; cuándo se leyó la conversación por última vez
let customTitle: string | null = null
let aiTitle: string | null = null
let firstLineName = ''
let titleReadAt: number | undefined
// El `PARK_HANDOFF` que este proceso ya tomó (W10): otra apertura de sesión no lo vuelve a tomar.
// Mientras no tomó nada, se reintenta en cada vuelta hasta `handoffUntil`
let handoffClaimed: string | undefined
let handoffUntil: number | undefined
// Los ids, en orden, de la última `/park list` que mostró esta sesión (más lo que aparcó después): los
// números de los comandos van con ella (R30). Sin lista mostrada, van con la pila de ahora.
let shownIds: string[] | undefined

export const register: Register = (on, options) => {
  settings = {
    delivery: options.delivery === 'send' ? 'send' : 'box',
    language: options.language === 'en' || options.language === 'es' ? options.language : 'auto'
  }

  on('session.start', async ($, e, next) => {
    // Una pista: si no se puede leer, queda el idioma del sistema
    const claudeLanguage = await $.settings.read({ key: 'language' }).catch(() => undefined)
    lang = resolveLanguage(settings.language, [typeof claudeLanguage === 'string' ? claudeLanguage : undefined, systemLocale()])

    host = {
      now: () => $.clock.now(),
      configDir: () => $.env.get('CLAUDE_CONFIG_DIR'),
      surface: () => $.session.surface(),
      readBox: () => $.prompt.read(),
      // Agregando, en una caja que se leyó vacía: una tecla que llegue entre la lectura y la escritura no se borra
      fillBox: (text: string) => $.prompt.fill({ text, mode: 'append' }),
      // Como mensaje del dueño: el modelo lo lee tal cual, sin «el plugin envió…»
      submit: (text: string) => $.prompt.submit({ text, asUser: true }),
      // Como si el dueño hubiera tecleado `/command args`
      runCommand: (command: string, args: string) => $.command.run({ command, args }),
      commandNames: async () => (await $.command.list()).map(command => command.name),
      agents: () => $.agent.list(),
      transcriptPath: async () => (await $.session.info()).transcriptPath,
      fileSize: async (path: string) => (await $.fs.stat(path)).size,
      readRange: (path: string, offset: number, length: number) => $.fs.read(path, { offset, length }),
      toast: (text: string) => $.ui.toast(text),
      status: (text: string) => $.ui.status(text),
      debug: (text: string) => $.ui.log(text, { to: 'debug' })
    }
    home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? ''
    if (home === '') throw new Error('park: neither USERPROFILE nor HOME is set')
    const id = await $.session.id()
    await openSession($, id, await startRoot($, id))
    startTimers($)
    await beatSafely()
    // Lo que la ventana mandó a esta terminal; la entrega de cada `POLL_MS` lo pone en la caja (o lo envía)
    await claimHandoff($).catch(reportFailure)

    await $.command.register({
      name: 'park',
      description: t(lang, 'cmd.description'),
      argumentHint: ARGUMENT_HINT,
      immediate: true
    })
    return next(e)
  })

  // Tras cada comando, la línea de estado (y la entrega, si la sesión está libre)
  on('command.run', { command: 'park' }, async ($, e) => {
    const answer = await runPark($, e.args)
    void tryDeliver()
    return answer
  })

  // Lo que manda el dueño: el nombre de la sesión, si al arrancar no había, y el destino del
  // elemento que estaba en su caja. El aviso de que terminó una tarea en segundo plano la saca de
  // la cuenta, llegue solo o pegado a otro mensaje (el del dueño, dentro de un recordatorio: R27);
  // se mira cuando `next(e)` resolvió, con el turno que abre el aviso ya empezado.
  on('prompt.submit', async ($, e, next) => {
    const result = await next(e)
    await endBackground(e.text)
    if (!e.isMeta && e.command === undefined && OWNER_ORIGINS.has(e.origin.kind)) {
      if (firstLineName === '') {
        firstLineName = nameOf(e.text)
        if (firstLineName !== '') {
          updateName()
          await beatSafely()
        }
      }
      // Solo lo que entró: un mensaje rechazado no saca nada de la caja
      if (result.drop === undefined) void serial(() => settleBox(e.text, false))
    }
    return result
  }).catch(($, e, next) => next(e))

  // Un comando del dueño (que no pasa por `prompt.submit` como su texto) resuelve un `/…` de su caja
  on('command.run', async ($, e, next) => {
    const result = await next(e)
    if (OWNER_ORIGINS.has(e.origin.kind)) {
      const line = e.args === '' ? `/${e.command}` : `/${e.command} ${e.args}`
      void serial(() => settleBox(line, true))
    }
    return result
  }).catch(($, e, next) => next(e))

  // La entrega no se espera dentro de los hooks de turno: `$.prompt.submit` y `$.command.run`
  // esperan a que la sesión quede libre, y el turno espera a sus hooks.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) applyTurn(onTurnStart(currentTurn()))
    const result = await next(e)
    if (e.agentId === undefined) {
      await beatSafely()
      void tryDeliver()
    }
    return result
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) applyTurn(onTurnComplete(currentTurn(), e.reason))
    const result = await next(e)
    if (e.agentId === undefined) {
      await beatSafely()
      void tryDeliver()
    }
    return result
  })

  // Lo que el lazo principal deja corriendo en segundo plano: el id de la tarea viene en lo que
  // contestó la herramienta, que se devuelve tal cual. Sin escribir el latido: la sesión sigue
  // ocupada en el turno que lanzó la tarea, y el latido siguiente lo cuenta.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined) {
      try {
        const task = backgroundTaskFrom(e.tool, result)
        if (task !== null) {
          backgroundTasks.add(task.id)
          if (task.agent) agentTasks.add(task.id)
        }
      } catch {}
    }
    return result
  })

  // Al cerrar: lo que esperaba a esta sesión vuelve a la pila y el último latido lleva `beat: 0`.
  // Tras un `/clear` el id cambia sin `session.start`: la sesión sigue como una nueva (R12).
  on('session.end', async ($, e, next) => {
    // Sin sesión abierta (session.start falló) no hay nada que cerrar ni que abrir
    const closing = store !== undefined && sessionId !== ''
    const oldId = sessionId
    if (closing) {
      // Lo entregado que no se pudo guardar, una última vez; lo que siga sin guardarse se pierde
      // con la sesión, y el barrido de abajo deja ese elemento en pendiente
      await flush()
      unsaved.length = 0
      saveWarned = false
      // Con los estados crudos (la sesión que cierra aún figura viva) y sin depender de su latido:
      // `cancel` acepta waiting e in-box y deja el elemento en su lugar (R14)
      const { items } = reduce(await store.load(), () => true)
      const at = await $.clock.now()
      for (const item of items) {
        if (item.target === oldId && (item.status === 'waiting' || item.status === 'in-box')) {
          await store.append('cancel', item.id, {}, at)
        }
      }
      stopTimers()
      closed = true
      await enqueue(() => saveRecord(0))
      // La sesión que sigue (tras /clear o /resume) no hereda lo que esta dejó en segundo plano
      backgroundTasks.clear()
      agentTasks.clear()
    }
    const result = await next(e)
    if (closing) {
      // Tras un /clear o un /resume el id cambia sin `session.start`: sigue como una sesión nueva (R12, R16)
      const newId = await $.session.id()
      if (newId !== oldId) {
        await openSession($, newId, e.reason === 'clear' ? root : await startRoot($, newId))
        applyTurn(initialTurn())
        startTimers($)
        await beatSafely()
        // Solo si al arrancar no se pudo tomar: el token es del proceso, se toma una vez
        await claimHandoff($).catch(reportFailure)
      }
    }
    return result
  }).catch(($, e, next) => next(e))

  // El registro del comando le mostraría a Claude lo aparcado: se deja el comando y se
  // quitan sus argumentos. Si algo falla, el registro sigue tal cual.
  on('session.append', { door: 'command' }, ($, e, next) => {
    let message = e.message
    try {
      if (message.content.some(block => typeof block.text === 'string' && RECORD.test(block.text))) {
        const content = message.content.map(block => typeof block.text === 'string'
          ? { ...block, text: block.text.replace(ARGS, EMPTY_ARGS) }
          : block)
        message = { ...message, content }
      }
    } catch {
      message = e.message
    }
    return next({ ...e, message })
  }).catch(($, e, next) => next(e))
}

/**
 * La raíz con que arrancó la sesión, una sola vez: la sesión no cambia de pila a media tarea.
 * Se guarda por id de sesión (R13), así un `session.start` repetido (recarga en caliente,
 * reactivar el mod) vuelve a la misma pila aunque la sesión ya se haya movido.
 */
async function startRoot ($: Engine, id: string): Promise<string> {
  // El almacén del mod es una ayuda: si falla, la raíz sale de la sesión y `/park` se registra igual
  const stored = await $.store.get(`root:${id}`).catch(() => undefined)
  if (typeof stored === 'string' && stored !== '') return stored
  // `platform` dice 'windows' (SessionInfo), no 'win32'
  const isWindows = (await $.session.info()).platform === 'windows'
  return normalizeRoot(await $.session.root(), isWindows)
}

/** Deja la sesión `id` abierta sobre la pila `startRoot`: su escritor, su nombre y su registro. */
async function openSession ($: Engine, id: string, startRoot: string): Promise<void> {
  await $.store.set(`root:${id}`, startRoot).catch(() => undefined)
  sessionId = id
  root = startRoot
  slug = workspaceSlug(root)
  closed = false
  shownIds = undefined
  // Tras /clear el motor no conserva la línea de estado: la sesión nueva la vuelve a fijar
  shownStatus = undefined
  writer = `s-${id}-${randomTag()}`
  store = createStore({
    fs: {
      read: (path: string) => $.fs.read(path),
      write: (path: string, text: string) => $.fs.write(path, text),
      list: (path: string) => $.fs.list(path),
      exists: (path: string) => $.fs.exists(path)
    },
    base: `${home.replace(/\\/g, '/').replace(/\/+$/, '')}/.park`,
    slug,
    writer,
    root
  })
  account = accountLabel(await $.env.get('CLAUDE_CONFIG_DIR'))
  // Si todavía no se puede leer la conversación, la primera línea sale del primer `prompt.submit`
  firstLineName = nameFromMessages(await $.session.messages().catch(() => []))
  // Los títulos son de la conversación de esta sesión: los de la anterior (antes de /clear) no siguen.
  // El latido que sigue a la apertura los busca.
  customTitle = null
  aiTitle = null
  titleReadAt = undefined
  updateName()
  handoffUntil = (await $.clock.now()) + HANDOFF_WINDOW_MS
}

/** El nombre de la sesión con lo que se sabe ahora (W11). */
function updateName (): void {
  sessionName = customTitle ?? aiTitle ?? firstLineName
}

/**
 * Busca el título de la pestaña en el final de la conversación (W11), en el latido: en el primero tras
 * abrir la sesión y después como mucho cada `TITLE_EVERY_MS`. La primera lectura tras abrir (aún sin
 * títulos: la apertura los vacía) retrocede hasta 1 MiB si hace falta (W11'); las demás leen solo el
 * final. Si no se puede leer (una sesión nueva aún no tiene archivo) o no aparece un título, se quedan
 * los que ya se habían visto.
 */
async function refreshTitle (): Promise<void> {
  if (host === undefined) return
  const now = await host.now()
  const opening = titleReadAt === undefined
  if (titleReadAt !== undefined && now - titleReadAt < TITLE_EVERY_MS) return
  titleReadAt = now
  try {
    const path = await host.transcriptPath()
    if (path !== '') {
      const found = await titlesNearEnd(path, opening ? TITLE_DEEP_READS : 1)
      customTitle = found.custom ?? customTitle
      aiTitle = found.ai ?? aiTitle
    }
  } catch {}
  updateName()
}

/**
 * Los títulos más recientes de la conversación, en hasta `reads` ventanas desde el final hacia atrás.
 * Se detiene en la primera ventana con un título; si solo trae el automático, mira una ventana más: el
 * del dueño se escribe justo antes que él y el borde pudo dejarlo fuera.
 */
async function titlesNearEnd (path: string, reads: number): Promise<{ custom: string | null; ai: string | null }> {
  let custom: string | null = null
  let ai: string | null = null
  if (host === undefined) return { custom, ai }
  let end = await host.fileSize(path)
  let lookedPast = false
  for (let i = 0; i < reads && end > 0; i++) {
    const offset = Math.max(0, end - TITLE_TAIL_BYTES)
    const found = titlesFromTranscript(await host.readRange(path, offset, end - offset))
    custom ??= found.custom
    ai ??= found.ai
    if (custom !== null || (ai !== null && lookedPast) || offset === 0) break
    if (ai !== null) lookedPast = true
    end = offset + TITLE_OVERLAP_BYTES
  }
  return { custom, ai }
}

/**
 * W10: la ventana abre una terminal con `PARK_HANDOFF=<token>` y deja sus elementos esperando a
 * `handoff:<token>`, que ninguna sesión es. La sesión que arranca con ese token los hace suyos (un
 * `run` hacia ella) y la entrega de siempre hace el resto. Se toma una vez, cuando escribió al menos un
 * `run`: lo recuerda este módulo y `$.store` (otra carga del mod, o un proceso hijo que herede la
 * variable, no lo vuelve a tomar); sin nada tomado, o mientras la sesión no tenga la terminal entre sus
 * superficies, se reintenta en cada vuelta hasta `handoffUntil`. Si
 * falla, nada se pierde: para los demás `handoff:<token>` nunca está viva y el elemento se ve pendiente.
 */
async function claimHandoff ($: Engine): Promise<void> {
  const token = await $.env.get('PARK_HANDOFF')
  if (token === undefined || token === '' || token === handoffClaimed) {
    handoffUntil = undefined
    return
  }
  const claimed = `handoff-claimed:${token}`
  if ((await $.store.get(claimed).catch(() => undefined)) !== undefined) {
    handoffClaimed = token
    handoffUntil = undefined
    return
  }
  // Solo el REPL de la terminal que abrió la ventana: un `claude -p` hijo que heredó la variable no dibuja en
  // ninguna superficie. Al arrancar la lista puede estar aún vacía: sin gastar el token, la vuelta lo reintenta
  if (!(await $.session.surfaces()).includes('terminal')) return
  // Con los estados crudos: con los derivados, lo que espera a `handoff:<token>` ya se ve pendiente
  const { items } = reduce(await store.load(), () => true)
  const at = await $.clock.now()
  let taken = 0
  for (const item of items) {
    if (item.status === 'waiting' && item.target === `handoff:${token}`) {
      await store.append('run', item.id, { target: sessionId }, at)
      taken++
    }
  }
  // Sin nada tomado el token no se gasta: lo que la ventana escriba en los próximos segundos llega igual
  if (taken === 0) return
  handoffClaimed = token
  handoffUntil = undefined
  await $.store.set(claimed, at).catch(() => undefined)
}

/** Desde la vuelta de entrega: otro intento mientras dura la ventana de `HANDOFF_WINDOW_MS`; luego se deja. */
async function retryHandoff ($: Engine): Promise<void> {
  if (handoffUntil === undefined) return
  if ((await $.clock.now()) > handoffUntil) {
    handoffUntil = undefined
    return
  }
  await claimHandoff($)
}

/** 8 caracteres al azar en base 36, nuevos cada vez que se abre una sesión (R31). */
function randomTag (): string {
  return Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join('')
}

/** El latido, y la mirada a la pila cada `POLL_MS` mientras la sesión está libre. */
function startTimers ($: Engine): void {
  stopTimers()
  beatTimer = $.clock.every(BEAT_MS, () => { void beatSafely() })
  pollTimer = $.clock.every(POLL_MS, () => {
    // En la cadena de entregas, antes de la entrega de esta vuelta
    if (handoffUntil !== undefined) void serial(() => retryHandoff($))
    if (!busy) void tryDeliver()
  })
}

function stopTimers (): void {
  beatTimer?.cancel()
  beatTimer = undefined
  pollTimer?.cancel()
  pollTimer = undefined
}

/** Cada `BEAT_MS` y en cada cambio de estado: el registro de la sesión con la hora de ahora. */
export function writeBeat (): Promise<void> {
  return enqueue(async () => {
    if (closed || host === undefined) return
    await refreshTitle()
    if (!closed) await saveRecord(await host.now())
  })
}

/** El latido no debe romper un turno ni un hook: si falla, el siguiente lo reintenta. */
async function beatSafely (): Promise<void> {
  await writeBeat().catch(() => undefined)
}

function enqueue (job: () => Promise<void>): Promise<void> {
  const run = writes.then(job)
  writes = run.catch(() => undefined)
  return run
}

async function saveRecord (beat: number): Promise<void> {
  if (host === undefined) return
  const sessionState: SessionState = busy ? 'busy' : backgroundTasks.size > 0 ? 'background' : 'idle'
  account = accountLabel(await host.configDir())
  const surface = (await host.surface()) ?? 'terminal'
  await store.saveSession({ v: 1, id: sessionId, slug, root, name: sessionName, account, surface, state: sessionState, beat })
}

/**
 * La primera línea que escribió el dueño, hasta 40 caracteres: sin los bloques con etiqueta y sin
 * las líneas que empiezan con `<` (R24). Vacío si el texto no trae ninguna.
 */
function nameOf (text: string): string {
  const line = text.replace(TAGGED_BLOCK, '').split(/\r?\n/).map(part => part.trim()).find(part => part !== '' && !part.startsWith('<'))
  return [...(line ?? '')].slice(0, NAME_MAX).join('')
}

/** Del primer mensaje del dueño (no una respuesta de herramienta) que da un nombre. */
function nameFromMessages (messages: { role: string; text: string; toolResults?: unknown[] }[]): string {
  for (const m of messages) {
    if (m.role !== 'user' || (m.toolResults?.length ?? 0) > 0) continue
    const name = nameOf(m.text)
    if (name !== '') return name
  }
  return ''
}

/** Cada aviso con estado final saca su tarea de la cuenta; si era la última, la sesión puede recibir. */
async function endBackground (text: string): Promise<void> {
  let ended = false
  for (const notice of parseTaskNotifications(text)) {
    if (isTerminalStatus(notice.status) && endTask(notice.id)) ended = true
  }
  if (!ended) return
  await beatSafely()
  void tryDeliver()
}

/** Saca la tarea `id` de la cuenta; si no estaba, no hace nada. */
function endTask (id: string): boolean {
  agentTasks.delete(id)
  return backgroundTasks.delete(id)
}

/**
 * La red de seguridad de los agentes (R27): uno que `$.agent.list()` da por terminado sale de la
 * cuenta aunque su aviso no haya llegado. No aparecer en la lista no dice nada: el motor lo quita
 * segundos después de terminar. Si la lista falla, la cuenta sigue igual.
 */
async function endFinishedAgents (): Promise<void> {
  if (agentTasks.size === 0 || host === undefined) return
  const agents = await host.agents().catch(() => [])
  let ended = false
  for (const agent of agents) {
    if (agentTasks.has(agent.id) && isEndedAgentStatus(agent.status) && endTask(agent.id)) ended = true
  }
  if (ended) await beatSafely()
}

/**
 * Entrega el siguiente elemento que espera a esta sesión, si está libre, y pone al día la línea
 * de estado. Una entrega a la vez; una llamada mientras otra espera su turno se une a esa, que
 * leerá la pila al empezar. Nunca rechaza: un fallo va al registro de depuración y la siguiente
 * vuelta lo reintenta.
 */
export function tryDeliver (): Promise<void> {
  queued ??= serial(async () => {
    queued = undefined
    await deliverNext()
  })
  return queued
}

function serial (job: () => Promise<void>): Promise<void> {
  const run = deliveries.then(job).catch(reportFailure)
  deliveries = run
  return run
}

function reportFailure (error: unknown): void {
  try {
    host?.debug(`park: ${error instanceof Error ? error.message : String(error)}`)
  } catch {}
}

async function deliverNext (): Promise<void> {
  if (closed || host === undefined) return
  await flush()
  // El archivo manda: se relee justo antes de entregar
  const { items } = await pile()
  // Lo que ya no espera puede volver a avisar si vuelve a esperar
  for (const id of warned) if (!items.some(item => item.id === id && item.status === 'waiting')) warned.delete(id)
  await endFinishedAgents()
  const item = pickDelivery(items, sessionId, { ...currentTurn(), background: backgroundTasks.size })
  if (item === null) return showStatus(items)
  const n = numberOf(item, items)
  if (settings.delivery === 'send') await send(item, n)
  else await putInBox(item, n)
  showStatus((await pile()).items)
}

/**
 * Guarda un evento de la entrega. Si no se puede, queda en `unsaved`: la pila lo cuenta igual y
 * se reintenta en la siguiente vuelta.
 */
async function record (type: string, id: string, data: object, n: number): Promise<void> {
  if (host === undefined) return
  unsaved.push({ type, id, data, at: await host.now(), n })
  await flush()
}

/** Guarda en orden lo que falta; al primer fallo se detiene y se lo dice al dueño una vez. */
async function flush (): Promise<void> {
  for (let event = unsaved[0]; event !== undefined; event = unsaved[0]) {
    try {
      await store.append(event.type, event.id, event.data, event.at)
    } catch (error) {
      reportFailure(error)
      if (!saveWarned) {
        saveWarned = true
        host?.toast(t(lang, 'toast.notSaved', { n: event.n, reason: error instanceof Error ? error.message : String(error) }))
      }
      return
    }
    unsaved.shift()
  }
  saveWarned = false
}

/**
 * Justo antes de llenar la caja o de enviar: si mientras tanto empezó un turno, o terminó uno que no
 * fue normal, en esta vuelta no se hace nada (la siguiente lo vuelve a mirar).
 */
const stillFree = () => !busy && lastTurnNormal

/** Solo en una caja vacía: si el dueño tiene texto escrito, se le avisa una vez y se reintenta. */
async function putInBox (item: Item, n: number): Promise<void> {
  if (host === undefined) return
  if ((await host.readBox()).text.trim() !== '') {
    if (!warned.has(item.id)) {
      warned.add(item.id)
      host.toast(t(lang, 'toast.boxBusy', { n }))
    }
    return
  }
  if (!stillFree()) return
  // Si la caja no lo toma (un diálogo abierto, sin caja), sigue esperando; `unanswered` cuenta como tomado
  if (!boxTookText(await host.fillBox(item.text))) return
  // El aviso de entrega va antes: el de un fallo al guardar, si lo hay, es el que queda a la vista
  host.toast(t(lang, 'toast.inBox', { n }))
  await record('in-box', item.id, { session: sessionId }, n)
}

/**
 * Como el dueño: un texto que empieza con el nombre de un comando que existe (`/compact …`) corre
 * como ese comando, y otro va como su mensaje. Si no entra, el elemento vuelve a pendiente en su
 * lugar, así no se reintenta cada `POLL_MS` (R19). El motor no deja mandar como mensaje un texto
 * que empieza con `/` (`/ruta/al/archivo …`): ese va a la caja, sin cambiarle nada, y el dueño da
 * Enter (R21).
 */
async function send (item: Item, n: number): Promise<void> {
  if (host === undefined) return
  const slash = isSlashText(item.text) ? SLASH_COMMAND.exec(item.text.trimStart()) : null
  const command = slash !== null && (await host.commandNames()).includes(slash[1] ?? '') ? slash : null
  if (command === null && isSlashText(item.text)) return putInBox(item, n)
  if (!stillFree()) return
  let reason: string | undefined
  try {
    if (command === null) reason = (await host.submit(item.text)).drop
    else await host.runCommand(command[1] ?? '', command[2] ?? '')
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error)
  }
  if (reason === undefined) {
    host.toast(t(lang, 'toast.sent', { n }))
    await record('sent', item.id, { session: sessionId, text: item.text }, n)
  } else {
    host.toast(t(lang, 'toast.notDelivered', { n, reason }))
    await record('cancel', item.id, {}, n)
  }
}

/**
 * El dueño mandó `text`: el elemento que estaba en su caja queda enviado si conserva su primera
 * línea, y si no, vuelve a la pila. Un comando (`isCommand`, su línea `/nombre args`) solo
 * resuelve un elemento que empieza con `/`.
 */
async function settleBox (text: string, isCommand: boolean): Promise<void> {
  if (closed || host === undefined) return
  const { items } = await pile()
  const item = items.find(other => other.status === 'in-box' && other.target === sessionId)
  if (item === undefined || (isCommand && !isSlashText(item.text))) return
  const n = numberOf(item, items)
  if (matchesParked(item.text, text)) await record('sent', item.id, { session: sessionId, text }, n)
  else await record('back', item.id, {}, n)
  showStatus((await pile()).items)
}

/** `count`: lo que hay en la pila del workspace; `waiting`: lo que espera a esta sesión. */
function showStatus (items: Item[]): void {
  const waiting = items.filter(item => item.status === 'waiting' && item.target === sessionId).length
  const text: string = t(lang, 'statusLine', { count: items.length, waiting })
  if (text === shownStatus) return
  shownStatus = text
  host?.status(text)
}

/**
 * La pila del workspace: los eventos de todos los escritores reducidos, con las
 * sesiones vivas según su latido.
 */
export async function state ($: Engine): Promise<{ items: Item[]; sent: Item[] }> {
  const { items, sent } = await snapshot(await $.clock.now())
  return { items, sent }
}

/** La pila como `state`, con el reloj de la sesión abierta (para lo que no tiene `$`). */
async function pile (): Promise<{ items: Item[]; sent: Item[] }> {
  if (host === undefined) throw new Error('park: no session is open')
  return snapshot(await host.now())
}

/** El elemento con ese número: la posición en la lista, empezando en 1. */
export function itemByNumber<T> (items: T[], n: number): T | undefined {
  return Number.isInteger(n) && n >= 1 ? items[n - 1] : undefined
}

/**
 * Lo que nombra cada número: la última lista que mostró esta sesión, con `undefined` donde su
 * elemento ya no está en la pila (enviado o quitado); sin lista mostrada, la pila de ahora (R30).
 */
function numbered (items: Item[]): (Item | undefined)[] {
  if (shownIds === undefined) return items
  const byId = new Map(items.map(item => [item.id, item]))
  return shownIds.map(id => byId.get(id))
}

/**
 * El número con que esta sesión nombra un elemento en sus avisos: su lugar en la última lista
 * mostrada (si esa lista no lo tenía, toma el número que sigue, como lo que se aparca después);
 * sin lista mostrada, su lugar en la pila. Así un número de un aviso es el que toman los comandos (R30).
 */
function numberOf (item: Item, items: Item[]): number {
  if (shownIds === undefined) return items.indexOf(item) + 1
  const i = shownIds.indexOf(item.id)
  return i >= 0 ? i + 1 : shownIds.push(item.id)
}

/** Tras un comando que tocó el elemento #n: su primera línea, solo en `ui.log` (el modelo no la lee). */
function showAffected ($: Engine, n: number, item: Item): void {
  $.ui.log(t(lang, 'listRow', { n, text: firstLine(item.text), status: '' }).trimEnd())
}

async function snapshot (now: number) {
  const [events, sessions] = await Promise.all([store.load(), store.loadSessions(now)])
  const byId = new Map<string, SessionRecord>(sessions.map((record: SessionRecord) => [record.id, record]))
  // Esta sesión, mientras está abierta, está viva aunque su registro diga otra cosa (un latido que no se escribió)
  const alive = (id: string) => {
    if (id === sessionId && !closed) return true
    const record = byId.get(id)
    return record !== undefined && isAlive(record, now)
  }
  // Lo que esta sesión entregó y aún no pudo guardar cuenta como guardado, después de lo suyo
  const pending = unsaved.map(({ type, id, data, at }) => ({ ...data, v: 1, w: writer, n: Number.MAX_SAFE_INTEGER, at, type, id }))
  const { items, sent }: { items: Item[]; sent: Item[] } = reduce([...events, ...pending], alive)
  return { items, sent, sessions: byId }
}

async function runPark ($: Engine, args: string): Promise<{ text: string }> {
  const command = parseCommand(args)
  const at = await $.clock.now()
  switch (command.kind) {
    case 'help':
      return { text: t(lang, 'cmd.help') }
    case 'run':
      return runItem($, command.n)
    case 'bad':
      return { text: t(lang, 'badUsage', { usage: usageOf(command.usage) }) }
    case 'add': {
      const event = await store.append('add', null, { text: command.text, related: { session: sessionId, name: sessionName, account } }, at)
      // Tras una lista, el número que se le da sigue esa numeración, y luego lo nombra a él (R30)
      let n: number
      if (shownIds === undefined) {
        const { items } = await state($)
        n = items.findIndex(item => item.id === event.id) + 1
      } else {
        n = shownIds.push(event.id)
      }
      return { text: t(lang, command.ambiguous ? 'addedAmbiguous' : 'added', { n }) }
    }
    case 'list':
      return list($)
  }

  // Los que cambian un elemento: un número que no nombra un elemento de la pila no escribe nada
  const { items } = await state($)
  const n: number = command.n
  const item = itemByNumber(numbered(items), n)
  if (item === undefined) return { text: t(lang, 'notFound', { n }) }
  switch (command.kind) {
    case 'edit':
      await store.append('edit', item.id, { text: command.text }, at)
      showAffected($, n, item)
      return { text: t(lang, 'edited', { n }) }
    case 'rm':
      await store.append('remove', item.id, {}, at)
      showAffected($, n, item)
      return { text: t(lang, 'removed', { n }) }
    case 'now':
      // Solo un elemento que espera: `now` no hace nada sobre otro estado
      if (item.status !== 'waiting' || !(await commit('now', item.id, {}, n, other => other.status === 'waiting'))) return { text: t(lang, 'notFound', { n }) }
      showAffected($, n, item)
      // Sin esperar la entrega: dentro de este hook, enviar el mensaje esperaría al turno que el hook retiene
      return { text: t(lang, 'nowSet', { n }) }
    case 'cancel':
      if (!(item.status === 'waiting' || item.status === 'in-box') || !(await commit('cancel', item.id, {}, n, isCancellable))) return { text: t(lang, 'notFound', { n }) }
      // En la caja de esta sesión: se vacía si tiene justo su texto; lo que el dueño cambió, se queda
      if (item.status === 'in-box' && item.target === sessionId) {
        const box = await $.prompt.read().catch(() => undefined)
        if (box?.text === item.text) await $.prompt.fill({ text: '', mode: 'replace' }).catch(() => undefined)
      }
      showAffected($, n, item)
      return { text: t(lang, 'cancelled', { n }) }
    case 'up': {
      // Un lugar arriba en la pila de ahora; R7: el primero ya está arriba y no se escribe nada
      const above = items[items.indexOf(item) - 1]
      if (above !== undefined) await store.append('move', item.id, { before: above.id }, at)
      return { text: t(lang, 'moved', { n }) }
    }
    case 'mv': {
      // R8: queda en la posición M de la pila sin él; más allá del final, al final
      const rest = items.filter(other => other.id !== item.id)
      await store.append('move', item.id, { before: itemByNumber(rest, command.m)?.id ?? null }, at)
      return { text: t(lang, 'moved', { n }) }
    }
  }
  throw new Error(`park: unknown command ${String(command.kind)}`)
}

const isRunnable = (item: Item) => item.status === 'pending' || item.status === 'waiting'
const isCancellable = (item: Item) => item.status === 'waiting' || item.status === 'in-box'
// `$.ui.ask` muestra de 2 a 4 opciones
const ASK_MAX = 4

/**
 * Escribe un evento del dueño por el mismo camino que la entrega (`record`, en su cadena): si no
 * se puede guardar, la pila lo cuenta igual. El elemento se vuelve a mirar justo antes: durante una
 * pregunta pudo cambiar. Devuelve si lo escribió.
 */
async function commit (type: string, id: string, data: object, n: number, valid: (item: Item) => boolean): Promise<boolean> {
  let written = false
  let failure: unknown
  await serial(async () => {
    try {
      const item = (await pile()).items.find(other => other.id === id)
      if (item === undefined || !valid(item)) return
      await record(type, id, data, n)
      written = true
    } catch (error) {
      failure = error
    }
  })
  if (failure !== undefined) throw failure
  return written
}

/** El nombre de una sesión para mostrarla: el suyo, o un id corto si no tiene. */
const labelOf = (session: SessionRecord) => session.name !== '' ? session.name : session.id.slice(0, 8)

/** Una etiqueta por sesión: con el id corto cuando otra sesión lleva el mismo nombre. */
function labelsOf (sessions: SessionRecord[]): string[] {
  return sessions.map(session => sessions.filter(other => labelOf(other) === labelOf(session)).length > 1
    ? `${labelOf(session)} (${session.id.slice(0, 8)})`
    : labelOf(session))
}

/**
 * `run [N]`: pregunta qué elemento (si falta) y a dónde va. Las preguntas muestran los elementos solo
 * por su número. Si el dueño cierra un diálogo no se escribe nada y se responde la ayuda.
 */
async function runItem ($: Engine, requested: number | undefined): Promise<{ text: string }> {
  const help = { text: t(lang, 'cmd.help') }
  // Rechaza cuando el dueño cierra el diálogo
  const ask = (question: string, options: string[]): Promise<string | undefined> =>
    $.ui.ask(question, options).then(answer => answer, () => undefined)
  const now = await $.clock.now()
  const { items, sessions } = await snapshot(now)
  const entries = numbered(items)

  let n = requested
  if (n === undefined) {
    const runnable = entries.flatMap((item, i) => item !== undefined && isRunnable(item) ? [{ item, n: i + 1 }] : [])
    if (runnable.length === 0) return { text: t(lang, items.length === 0 ? 'listEmpty' : 'nothingToRun') }
    if (runnable.length === 1) {
      n = runnable[0]?.n
    } else {
      const answer = await ask(t(lang, 'ask.whichItem'), runnable.slice(0, ASK_MAX).map(entry => `#${entry.n}`))
      const typed = answer === undefined ? null : /^\s*#?(\d+)\s*$/.exec(answer)
      if (typed === null) return help
      n = Number(typed[1])
    }
  }
  const item = n === undefined ? undefined : itemByNumber(entries, n)
  if (n === undefined || item === undefined || !isRunnable(item)) return { text: t(lang, 'notFound', { n: n ?? 0 }) }

  const others = openSessions([...sessions.values()], now).filter(session => session.id !== sessionId)
  const related = item.related?.session
  const relatedRecord = related === undefined || related === sessionId ? undefined : others.find(session => session.id === related)
  const labels = {
    related: relatedRecord === undefined ? undefined : t(lang, 'ask.related', { session: labelOf(relatedRecord) }),
    thisSession: t(lang, 'ask.thisSession'),
    otherOpen: others.length > 0 ? t(lang, 'ask.otherOpen') : undefined,
    newSession: t(lang, 'ask.newSession')
  }
  const options = [labels.related, labels.thisSession, labels.otherOpen, labels.newSession].filter((label): label is string => label !== undefined)
  const where = await ask(t(lang, 'ask.where', { n }), options)
  if (where === undefined) return help

  let target: string
  if (where === labels.newSession) {
    // Sin abrir terminal: el texto del dueño no pasa por la línea de comandos de ningún shell
    const copied = await $.ui.copy({ text: item.text })
    if (!copied.isCopied) return { text: t(lang, 'copyFailed', { n, reason: copied.reason ?? '' }) }
    showAffected($, n, item)
    return { text: t(lang, 'copiedForNew', { n }) }
  } else if (where === labels.thisSession) {
    target = sessionId
  } else if (labels.related !== undefined && where === labels.related && relatedRecord !== undefined) {
    target = relatedRecord.id
  } else if (where === labels.otherOpen && others.length === 1) {
    // Con una sola otra sesión abierta no hay nada que elegir: se confirma con su nombre (E1); el
    // nombre de una sesión no es texto de un elemento. Cancelar o cerrar no escribe nada.
    const [only] = others
    const yes = t(lang, 'ask.yes')
    if (only === undefined) return help
    const answer = await ask(t(lang, 'ask.confirmSession', { n, session: labelOf(only) }), [yes, t(lang, 'ask.cancel')])
    if (answer !== yes) return help
    target = only.id
  } else if (where === labels.otherOpen) {
    const choices = others.slice(0, ASK_MAX)
    const shown = labelsOf(choices)
    const answer = await ask(t(lang, 'ask.whichSession'), shown)
    if (answer === undefined) return help
    // Una etiqueta o un nombre exactos, o un prefijo de id que solo lleve a una sesión; lo vacío no elige nada
    const text = answer.trim()
    const byName = [...choices.filter((_, i) => shown[i] === text), ...others.filter(session => session.name === text || session.id === text)]
    const byPrefix = others.filter(session => session.id.startsWith(text))
    const matches = text === '' ? [] : byName.length > 0 ? [...new Set(byName)] : byPrefix
    const chosen = matches.length === 1 ? matches[0] : undefined
    if (chosen === undefined) return { text: t(lang, 'sessionNotFound', { n }) }
    target = chosen.id
  } else {
    return help
  }
  if (!(await commit('run', item.id, { target }, n, isRunnable))) return { text: t(lang, 'notFound', { n }) }
  showAffected($, n, item)
  // La entrega la lanza el hook de /park al terminar (no se espera aquí, como en los hooks de turno)
  return { text: t(lang, 'queued', { n }) }
}

/**
 * Cada fila va a `$.ui.log`, que el modelo no lee; la respuesta solo dice cuántas. Desde aquí, los
 * números de los comandos de esta sesión nombran lo que muestra esta lista (R30).
 */
async function list ($: Engine): Promise<{ text: string }> {
  const { items, sessions } = await snapshot(await $.clock.now())
  shownIds = items.map(item => item.id)
  if (items.length === 0) {
    $.ui.log(t(lang, 'listEmpty'))
  } else {
    $.ui.log(t(lang, 'listHeader', { count: items.length }))
    items.forEach((item, i) => {
      $.ui.log(t(lang, 'listRow', { n: i + 1, text: item.text, status: statusOf(item, sessions) }).trimEnd())
    })
  }
  return { text: t(lang, items.length === 1 ? 'listShown.one' : 'listShown.other', { count: items.length }) }
}

function statusOf (item: Item, sessions: Map<string, SessionRecord>): string {
  if (item.status === 'pending' || item.target === null) return t(lang, 'status.pending')
  const target = sessions.get(item.target)
  const session = target?.name || item.target
  if (item.status === 'in-box') return t(lang, 'status.inBox', { session })
  const reason = target?.state === 'background' ? 'reason.background' : 'reason.turn'
  return t(lang, 'status.waiting', { session, reason: t(lang, reason) })
}

/** La línea de la ayuda que enseña la forma del subcomando. */
function usageOf (usage: string): string {
  const prefix = `/park ${usage} `
  const lines: string[] = t(lang, 'cmd.help').split('\n')
  return lines.find(line => line.startsWith(prefix)) ?? prefix.trimEnd()
}

/** El idioma del sistema, si el entorno del mod tiene `Intl`. */
function systemLocale (): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    return undefined
  }
}
