/**
 * Eventos de la pila y su estado. Cada escritor agrega eventos a su propio
 * archivo .jsonl; el estado de la pila sale de mezclar los eventos de todos.
 */

/**
 * @typedef {Object} Related
 * @property {string} session
 * @property {string} name
 * @property {string} account
 */

/**
 * Un evento (una línea JSON). Además de estos campos lleva los datos de su tipo
 * (`text`, `related`, `before`, `target`, `session`).
 *
 * @typedef {Object} Event
 * @property {1} v Versión del formato.
 * @property {string} w Escritor (`s-<sessionId>` para una sesión).
 * @property {number} n Contador propio del escritor.
 * @property {number} at Milisegundos.
 * @property {'add'|'edit'|'remove'|'move'|'run'|'now'|'cancel'|'in-box'|'sent'|'back'} type
 * @property {string} id Elemento al que se refiere (`${w}:${n}` en un `add`).
 * @property {string} [text]
 * @property {Related} [related]
 * @property {string|null} [before]
 * @property {string} [target]
 * @property {string} [session]
 */

/**
 * @typedef {Object} Item
 * @property {string} id
 * @property {string} text
 * @property {number} created
 * @property {number|null} edited
 * @property {Related|null} related
 * @property {'pending'|'waiting'|'in-box'|'sent'} status
 * @property {string|null} target
 * @property {boolean} now
 * @property {number|null} sentAt
 * @property {string|null} sentSession
 */

/**
 * Lee un registro: una línea JSON por evento. Las líneas vacías o mal formadas
 * se saltan sin lanzar error.
 *
 * @param {string} text
 * @returns {Event[]}
 */
export function parseLog(text) {
  const events = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      const parsed = JSON.parse(line)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) events.push(parsed)
    } catch {
      // línea rota (p. ej. escritura cortada): se salta
    }
  }
  return events
}

/** Los tipos cuyo evento lleva el texto del elemento. */
const WITH_TEXT = new Set(['add', 'edit', 'sent'])

/**
 * Si un valor tiene la forma de un evento: `type`, `id` y `w` de texto, `at`
 * finito y `n` entero; además `text` de texto en `add`, `edit` y `sent`, y
 * `target` de texto en `run`. Una línea JSON válida sin esa forma (escrita a
 * medias, o por otra versión) se salta al calcular la pila.
 *
 * @param {unknown} e
 * @returns {e is Event}
 */
export function isEvent(e) {
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return false
  const { type, id, w, at, n, text, target } = /** @type {Record<string, unknown>} */ (e)
  if (typeof type !== 'string' || typeof id !== 'string' || typeof w !== 'string') return false
  if (typeof at !== 'number' || !Number.isFinite(at) || !Number.isInteger(n)) return false
  if (WITH_TEXT.has(type) && typeof text !== 'string') return false
  if (type === 'run' && typeof target !== 'string') return false
  return true
}

/**
 * Serializa un evento como una línea de registro.
 *
 * @param {Event} event
 * @returns {string}
 */
export function formatEvent(event) {
  return JSON.stringify(event) + '\n'
}

/**
 * Calcula la pila a partir de los eventos de todos los escritores. Ordena por
 * `at`, luego `w`, luego `n`, y los aplica; ignora los eventos sin la forma de
 * un evento (`isEvent`), los de elementos que no existen o ya se quitaron y las
 * transiciones que no están permitidas.
 *
 * @param {Event[]} events
 * @param {(sessionId: string) => boolean} alive Si una sesión sigue viva.
 * @returns {{ items: Item[], sent: Item[] }} `items`: no enviados, en el orden de
 *   la pila; `sent`: enviados, el más reciente primero.
 */
export function reduce(events, alive) {
  const sorted = events.filter(isEvent).sort((a, b) => a.at - b.at || compareText(a.w, b.w) || a.n - b.n)

  /** @type {Map<string, Item>} */
  const byId = new Map()
  /** @type {string[]} */
  let order = []
  const toEnd = (id) => {
    order = order.filter((x) => x !== id)
    order.push(id)
  }

  for (const e of sorted) {
    if (e.type === 'add') {
      if (byId.has(e.id)) continue
      byId.set(e.id, {
        id: e.id,
        text: e.text,
        created: e.at,
        edited: null,
        related: e.related ?? null,
        status: 'pending',
        target: null,
        now: false,
        sentAt: null,
        sentSession: null,
      })
      order.push(e.id)
      continue
    }

    const item = byId.get(e.id)
    if (!item) continue
    const { status } = item

    switch (e.type) {
      case 'edit':
        item.text = e.text
        item.edited = e.at
        break
      case 'remove':
        byId.delete(e.id)
        order = order.filter((x) => x !== e.id)
        break
      case 'move': {
        if (status === 'sent') break
        order = order.filter((x) => x !== e.id)
        const at = e.before == null ? -1 : order.indexOf(e.before)
        if (at === -1) order.push(e.id)
        else order.splice(at, 0, e.id)
        break
      }
      case 'run':
        if (status !== 'pending' && status !== 'waiting') break
        item.status = 'waiting'
        item.target = e.target
        item.now = false
        break
      case 'now':
        if (status === 'waiting') item.now = true
        break
      case 'cancel':
        if (status === 'waiting' || status === 'in-box') toPending(item)
        break
      case 'in-box':
        if (status === 'waiting' && item.target === e.session) item.status = 'in-box'
        break
      case 'sent':
        if (status !== 'waiting' && status !== 'in-box') break
        item.status = 'sent'
        item.text = e.text
        item.sentAt = e.at
        item.sentSession = e.session
        item.target = null
        item.now = false
        break
      case 'back':
        if (status !== 'in-box' && status !== 'sent') break
        toPending(item)
        toEnd(e.id)
        break
      default:
        break
    }
  }

  const items = []
  const sent = []
  for (const id of order) {
    const item = byId.get(id)
    if (item.status === 'sent') {
      sent.push(item)
      continue
    }
    if ((item.status === 'waiting' || item.status === 'in-box') && !alive(item.target)) toPending(item)
    items.push(item)
  }
  // Orden estable: ante el mismo `sentAt`, el que va después en la pila va primero.
  sent.reverse().sort((a, b) => b.sentAt - a.sentAt)
  return { items, sent }
}

/** @param {Item} item */
function toPending(item) {
  item.status = 'pending'
  item.target = null
  item.now = false
  item.sentAt = null
  item.sentSession = null
}

/**
 * Comparación por unidades de código, independiente del idioma del sistema.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}
