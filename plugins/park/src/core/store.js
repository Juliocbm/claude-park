/**
 * Almacenamiento por escritor: cada escritor agrega eventos solo a sus propios
 * archivos `.jsonl`, así que dos escritores nunca se pisan. Todo el acceso a
 * archivos entra por `fs`.
 *
 * Los archivos de un escritor son `${writer}.jsonl` y, cuando el actual pasa de
 * `ROLL_BYTES`, `${writer}.1.jsonl`, `${writer}.2.jsonl`… (R29): `$.fs` no lee ni
 * escribe 4 MiB o más de una vez, y releer un archivo enorme cada pocos segundos
 * cuesta.
 */
import { parseLog, formatEvent } from './events.js'
import { STALE_MS } from './sessions.js'

/** Pasado este tamaño (bytes UTF-8), los eventos nuevos van al siguiente archivo propio. */
export const ROLL_BYTES = 1024 * 1024

/** Ningún archivo llega a este tamaño (bytes UTF-8): `$.fs` no lo lee ni lo escribe de una vez. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024

const EXTENSION = '.jsonl'
const encoder = new TextEncoder()

/** @param {string} text @returns {number} */
const bytesOf = (text) => encoder.encode(text).length

/**
 * @typedef {Object} FsEntry
 * @property {string} name
 * @property {number} [size] Bytes de un archivo.
 * @property {number} [mtimeMs] Última modificación de un archivo (ms); 0 si no se sabe.
 */

/**
 * @typedef {Object} FsLike
 * @property {(path: string) => Promise<string>} read Rechaza si no existe.
 * @property {(path: string, text: string) => Promise<void>} write Reemplaza el archivo entero.
 * @property {(path: string) => Promise<FsEntry[]>} list Rechaza si no existe.
 * @property {(path: string) => Promise<boolean>} exists
 */

/**
 * @typedef {Object} SessionRecord
 * @property {1} v
 * @property {string} id
 * @property {string} slug
 * @property {string} root
 * @property {string} name
 * @property {string} account
 * @property {string} surface
 * @property {'busy'|'background'|'idle'} state
 * @property {number} beat Milisegundos del último latido.
 */

/**
 * Si la lista dio el tamaño y la hora del archivo: sin ellos no se puede saber si cambió.
 *
 * @param {FsEntry} entry
 * @returns {entry is { name: string, size: number, mtimeMs: number }}
 */
const isStamped = (entry) => Number.isFinite(entry.size) && Number.isFinite(entry.mtimeMs) && /** @type {number} */ (entry.mtimeMs) > 0

/**
 * El número de un archivo propio (`${writer}.jsonl` es el 0, `${writer}.k.jsonl` el k), o -1 si es de otro.
 *
 * @param {string} name
 * @param {string} writer
 * @returns {number}
 */
function ownIndex(name, writer) {
  if (name === `${writer}${EXTENSION}`) return 0
  if (!name.startsWith(`${writer}.`) || !name.endsWith(EXTENSION)) return -1
  const k = name.slice(writer.length + 1, -EXTENSION.length)
  return /^[1-9]\d*$/.test(k) ? Number(k) : -1
}

/** @param {string} writer @param {number} k @returns {string} */
const ownName = (writer, k) => (k === 0 ? `${writer}${EXTENSION}` : `${writer}.${k}${EXTENSION}`)

/**
 * @param {{ fs: FsLike, base: string, slug: string, writer: string, root: string }} opts
 */
export function createStore({ fs, base, slug, writer, root }) {
  const dir = `${base}/ws/${slug}`
  const logDir = `${dir}/log`
  const sessionsDir = `${dir}/sessions`

  /**
   * El archivo propio en curso (su número, su texto y sus bytes) y el contador;
   * se leen la primera vez.
   *
   * @type {{ k: number, text: string, bytes: number } | null}
   */
  let current = null
  let n = 0
  let workspaceWritten = false
  /** Cola: los append de este escritor se ejecutan uno tras otro. */
  let chain = Promise.resolve()
  /**
   * Lo ya leído de cada registro, con el tamaño y la hora con que lo dio la lista.
   *
   * @type {Map<string, { size: number, mtimeMs: number, events: object[] }>}
   */
  const cache = new Map()

  /** Mis archivos: el último en curso, y el contador sigue al mayor n propio de todos (R29). */
  async function openOwn() {
    // Solo "no existe" significa vacío; cualquier otro error de lectura se propaga.
    const entries = (await fs.exists(logDir)) ? await fs.list(logDir) : []
    const own = entries
      .map(({ name }) => ownIndex(name, writer))
      .filter((k) => k >= 0)
      .sort((a, b) => a - b)
    let last = { k: 0, text: '' }
    let max = -1
    for (const k of own) {
      const text = await fs.read(`${logDir}/${ownName(writer, k)}`)
      // Contador: mayor n propio + 1 (parseLog salta líneas rotas, contarlas repetiría ids).
      for (const e of parseLog(text)) if (e.w === writer && Number.isInteger(e.n)) max = Math.max(max, e.n)
      last = { k, text }
    }
    return { file: { ...last, bytes: bytesOf(last.text) }, n: max + 1 }
  }

  /**
   * @param {string} type
   * @param {string|null} id
   * @param {object} data
   * @param {number} at
   */
  async function appendNow(type, id, data, at) {
    let file = current
    let next_n = n
    if (file === null) ({ file, n: next_n } = await openOwn())
    const event = { ...data, v: 1, w: writer, n: next_n, at, type, id: id ?? `${writer}:${next_n}` }
    const line = formatEvent(event)
    const lineBytes = bytesOf(line)
    if (lineBytes >= MAX_FILE_BYTES) throw new Error('park: the event is too large to save')
    // Antes de escribir el registro: si falla, no queda nada guardado.
    if (!workspaceWritten) {
      const ws = `${dir}/workspace.json`
      if (!(await fs.exists(ws))) await fs.write(ws, JSON.stringify({ root }))
      workspaceWritten = true
    }
    // Una escritura cortada puede dejar una línea sin salto final.
    let sep = file.text !== '' && !file.text.endsWith('\n') ? '\n' : ''
    // Pasado ROLL_BYTES, o si con este evento llegaría a MAX_FILE_BYTES, sigue en el siguiente archivo.
    if (file.bytes > 0 && (file.bytes > ROLL_BYTES || file.bytes + sep.length + lineBytes >= MAX_FILE_BYTES)) {
      file = { k: file.k + 1, text: '', bytes: 0 }
      sep = ''
    }
    const text = file.text + sep + line
    await fs.write(`${logDir}/${ownName(writer, file.k)}`, text)
    current = { k: file.k, text, bytes: file.bytes + sep.length + lineBytes }
    n = next_n + 1
    return event
  }

  return {
    /**
     * Todos los eventos de todos los escritores. Un registro que la lista da con
     * el mismo tamaño y la misma hora que la vez anterior no se vuelve a leer.
     */
    async load() {
      let entries
      try {
        entries = await fs.list(logDir)
      } catch {
        return []
      }
      const events = []
      const listed = new Set()
      for (const entry of entries) {
        const { name } = entry
        if (!name.endsWith(EXTENSION)) continue
        listed.add(name)
        const cached = cache.get(name)
        if (cached !== undefined && isStamped(entry) && cached.size === entry.size && cached.mtimeMs === entry.mtimeMs) {
          events.push(...cached.events)
          continue
        }
        const parsed = parseLog(await fs.read(`${logDir}/${name}`))
        if (isStamped(entry)) cache.set(name, { size: entry.size, mtimeMs: entry.mtimeMs, events: parsed })
        else cache.delete(name)
        events.push(...parsed)
      }
      for (const name of cache.keys()) if (!listed.has(name)) cache.delete(name)
      return events
    },

    /**
     * Agrega un evento a mi registro. Para `add`, `id` es null y se asigna
     * `${writer}:${n}`.
     *
     * @param {string} type
     * @param {string|null} id
     * @param {object} data
     * @param {number} at
     */
    append(type, id, data, at) {
      const run = chain.then(() => appendNow(type, id, data, at))
      chain = run.catch(() => {})
      return run
    },

    /** @param {SessionRecord} record */
    async saveSession(record) {
      await fs.write(`${sessionsDir}/${record.id}.json`, JSON.stringify(record))
    },

    /**
     * Los registros de sesión. Con `now`, el que nadie escribió en más de
     * `STALE_MS` es de una sesión cerrada y ni se lee (R29).
     *
     * @param {number} [now] Milisegundos.
     * @returns {Promise<SessionRecord[]>}
     */
    async loadSessions(now) {
      let entries
      try {
        entries = await fs.list(sessionsDir)
      } catch {
        return []
      }
      const records = []
      for (const entry of entries) {
        const { name } = entry
        if (!name.endsWith('.json')) continue
        if (now !== undefined && isStamped(entry) && now - entry.mtimeMs > STALE_MS) continue
        try {
          const record = JSON.parse(await fs.read(`${sessionsDir}/${name}`))
          if (record !== null && typeof record === 'object' && typeof record.beat === 'number') records.push(record)
        } catch {
          // archivo ilegible: se salta
        }
      }
      return records
    },
  }
}
