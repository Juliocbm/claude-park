// Park como mod de Claude Code: un solo hooks module que conecta el núcleo con `$`.
//
// - `/park` es un comando inmediato: corre al instante aunque Claude esté trabajando.
// - El modelo nunca lee un elemento: el `{ text }` de cada respuesta sale de una clave †
//   de i18n.js, la lista va a `$.ui.log` (que no llega al modelo) y los argumentos de
//   `/park` se borran del registro con `session.append`.
// - La pila vive en ~/.park/, un archivo por escritor (store.js).
import type { EngineInterface, Register } from 'claude-code'

import { reduce, type Item } from '../src/core/events.js'
import { parseCommand } from '../src/core/parse.js'
import { accountLabel, isAlive } from '../src/core/sessions.js'
import { createStore } from '../src/core/store.js'
import { resolveLanguage, t, type Lang } from '../src/core/i18n.js'
import { normalizeRoot, workspaceSlug } from '../src/core/workspace.js'

type Engine = EngineInterface
type Store = ReturnType<typeof createStore>
type SessionRecord = { id: string; name: string; state: 'busy' | 'background' | 'idle'; beat: number }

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
// Nombre de la sesión: lo llena la Tarea 8 (primera línea del primer mensaje del dueño)
export let sessionName = ''
export let account = 'default'

export const register: Register = (on, options) => {
  settings = {
    delivery: options.delivery === 'send' ? 'send' : 'box',
    language: options.language === 'en' || options.language === 'es' ? options.language : 'auto'
  }

  on('session.start', async ($, e, next) => {
    // Una pista: si no se puede leer, queda el idioma del sistema
    const claudeLanguage = await $.settings.read({ key: 'language' }).catch(() => undefined)
    lang = resolveLanguage(settings.language, [typeof claudeLanguage === 'string' ? claudeLanguage : undefined, systemLocale()])

    sessionId = await $.session.id()
    account = accountLabel(await $.env.get('CLAUDE_CONFIG_DIR'))
    // La raíz donde arrancó la sesión, una sola vez: la sesión no cambia de pila a media tarea.
    // `platform` dice 'windows' (SessionInfo), no 'win32'
    const isWindows = (await $.session.info()).platform === 'windows'
    const root = normalizeRoot(await $.session.root(), isWindows)
    const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
    if (home === undefined) throw new Error('park: neither USERPROFILE nor HOME is set')
    store = createStore({
      fs: {
        read: (path: string) => $.fs.read(path),
        write: (path: string, text: string) => $.fs.write(path, text),
        list: (path: string) => $.fs.list(path),
        exists: (path: string) => $.fs.exists(path)
      },
      base: `${home.replace(/\\/g, '/').replace(/\/+$/, '')}/.park`,
      slug: workspaceSlug(root),
      writer: `s-${sessionId}`,
      root
    })

    await $.command.register({
      name: 'park',
      description: t(lang, 'cmd.description'),
      argumentHint: ARGUMENT_HINT,
      immediate: true
    })
    return next(e)
  })

  on('command.run', { command: 'park' }, ($, e) => runPark($, e.args))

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
 * La pila del workspace: los eventos de todos los escritores reducidos, con las
 * sesiones vivas según su latido.
 */
export async function state ($: Engine): Promise<{ items: Item[]; sent: Item[] }> {
  const { items, sent } = await snapshot($)
  return { items, sent }
}

/** El elemento con ese número: la posición en la lista, empezando en 1. */
export function itemByNumber (items: Item[], n: number): Item | undefined {
  return Number.isInteger(n) && n >= 1 ? items[n - 1] : undefined
}

async function snapshot ($: Engine) {
  const [events, sessions, now] = await Promise.all([store.load(), store.loadSessions(), $.clock.now()])
  const byId = new Map<string, SessionRecord>(sessions.map((record: SessionRecord) => [record.id, record]))
  const alive = (id: string) => {
    const record = byId.get(id)
    return record !== undefined && isAlive(record, now)
  }
  const { items, sent }: { items: Item[]; sent: Item[] } = reduce(events, alive)
  return { items, sent, sessions: byId }
}

async function runPark ($: Engine, args: string): Promise<{ text: string }> {
  const command = parseCommand(args)
  const at = await $.clock.now()
  switch (command.kind) {
    case 'help':
    // R3: hasta la Tarea 10
    case 'run':
    case 'now':
    case 'cancel':
      return { text: t(lang, 'cmd.help') }
    case 'bad':
      return { text: t(lang, 'badUsage', { usage: usageOf(command.usage) }) }
    case 'add': {
      const event = await store.append('add', null, { text: command.text, related: { session: sessionId, name: sessionName, account } }, at)
      const { items } = await state($)
      const n = items.findIndex(item => item.id === event.id) + 1
      return { text: t(lang, command.ambiguous ? 'addedAmbiguous' : 'added', { n }) }
    }
    case 'list':
      return list($)
  }

  // Los que cambian un elemento: un número fuera de rango no escribe nada
  const { items } = await state($)
  const n: number = command.n
  const item = itemByNumber(items, n)
  if (item === undefined) return { text: t(lang, 'notFound', { n }) }
  switch (command.kind) {
    case 'edit':
      await store.append('edit', item.id, { text: command.text }, at)
      return { text: t(lang, 'edited', { n }) }
    case 'rm':
      await store.append('remove', item.id, {}, at)
      return { text: t(lang, 'removed', { n }) }
    case 'up': {
      // Antes del elemento N-1; R7: el primero ya está arriba y no se escribe nada
      const above = itemByNumber(items, n - 1)
      if (above !== undefined) await store.append('move', item.id, { before: above.id }, at)
      return { text: t(lang, 'moved', { n }) }
    }
    case 'mv': {
      // R8: queda en la posición M de la lista sin él; más allá del final, al final
      const rest = items.filter(other => other.id !== item.id)
      await store.append('move', item.id, { before: itemByNumber(rest, command.m)?.id ?? null }, at)
      return { text: t(lang, 'moved', { n }) }
    }
  }
  throw new Error(`park: unknown command ${String(command.kind)}`)
}

/** Cada fila va a `$.ui.log`, que el modelo no lee; la respuesta solo dice cuántas. */
async function list ($: Engine): Promise<{ text: string }> {
  const { items, sessions } = await snapshot($)
  if (items.length === 0) {
    $.ui.log(t(lang, 'listEmpty'))
  } else {
    $.ui.log(t(lang, 'listHeader', { count: items.length }))
    items.forEach((item, i) => {
      $.ui.log(t(lang, 'listRow', { n: i + 1, text: item.text, status: statusOf(item, sessions) }).trimEnd())
    })
  }
  return { text: t(lang, 'listShown', { count: items.length }) }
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
