/**
 * Almacenamiento por escritor: cada escritor agrega eventos solo a su propio
 * archivo `.jsonl`, así que dos escritores nunca se pisan. Todo el acceso a
 * archivos entra por `fs`.
 */
import { parseLog, formatEvent } from './events.js'

/**
 * @typedef {Object} FsLike
 * @property {(path: string) => Promise<string>} read Rechaza si no existe.
 * @property {(path: string, text: string) => Promise<void>} write Reemplaza el archivo entero.
 * @property {(path: string) => Promise<{ name: string }[]>} list Rechaza si no existe.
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
 * @param {{ fs: FsLike, base: string, slug: string, writer: string, root: string }} opts
 */
export function createStore({ fs, base, slug, writer, root }) {
  const dir = `${base}/ws/${slug}`
  const logDir = `${dir}/log`
  const sessionsDir = `${dir}/sessions`
  const ownFile = `${logDir}/${writer}.jsonl`

  /** Contenido de mi archivo y contador; se leen la primera vez. */
  let text = null
  let n = 0
  let workspaceWritten = false
  /** Cola: los append de este escritor se ejecutan uno tras otro. */
  let chain = Promise.resolve()

  /**
   * @param {string} type
   * @param {string|null} id
   * @param {object} data
   * @param {number} at
   */
  async function appendNow(type, id, data, at) {
    let current = text
    let next_n = n
    if (current === null) {
      // Solo "no existe" significa vacío; cualquier otro error de lectura se propaga.
      current = (await fs.exists(ownFile)) ? await fs.read(ownFile) : ''
      // Contador: mayor n propio + 1 (parseLog salta líneas rotas, contarlas repetiría ids).
      next_n = parseLog(current).reduce((max, e) => (e.w === writer && Number.isInteger(e.n) ? Math.max(max, e.n + 1) : max), 0)
    }
    // Antes de escribir el registro: si falla, no queda nada guardado.
    if (!workspaceWritten) {
      const file = `${dir}/workspace.json`
      if (!(await fs.exists(file))) await fs.write(file, JSON.stringify({ root }))
      workspaceWritten = true
    }
    const event = { ...data, v: 1, w: writer, n: next_n, at, type, id: id ?? `${writer}:${next_n}` }
    // Una escritura cortada puede dejar una línea sin salto final.
    const sep = current !== '' && !current.endsWith('\n') ? '\n' : ''
    const next = current + sep + formatEvent(event)
    await fs.write(ownFile, next)
    text = next
    n = next_n + 1
    return event
  }

  return {
    /** Todos los eventos de todos los escritores. */
    async load() {
      let entries
      try {
        entries = await fs.list(logDir)
      } catch {
        return []
      }
      const events = []
      for (const { name } of entries) {
        if (!name.endsWith('.jsonl')) continue
        events.push(...parseLog(await fs.read(`${logDir}/${name}`)))
      }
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

    /** @returns {Promise<SessionRecord[]>} */
    async loadSessions() {
      let entries
      try {
        entries = await fs.list(sessionsDir)
      } catch {
        return []
      }
      const records = []
      for (const { name } of entries) {
        if (!name.endsWith('.json')) continue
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
