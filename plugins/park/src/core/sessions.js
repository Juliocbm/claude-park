/**
 * Registro de sesiones: cada sesión viva guarda un latido; una sesión sin
 * latido reciente se considera cerrada.
 */

/** Cada cuánto late una sesión (ms). */
export const BEAT_MS = 5_000

/** Un latido más viejo que esto da la sesión por cerrada (ms). */
export const STALE_MS = 30_000

/**
 * @param {{ beat: number }} record
 * @param {number} now Milisegundos.
 * @returns {boolean}
 */
export function isAlive(record, now) {
  return now - record.beat <= STALE_MS
}

/**
 * Las sesiones vivas, la de latido más reciente primero.
 *
 * @template {{ beat: number }} R
 * @param {R[]} records
 * @param {number} now
 * @returns {R[]}
 */
export function openSessions(records, now) {
  return records.filter((r) => isAlive(r, now)).sort((a, b) => b.beat - a.beat)
}

/**
 * Nombre de la cuenta: el último segmento de la carpeta de configuración, o
 * `'default'` si no hay.
 *
 * @param {string|undefined} configDir
 * @returns {string}
 */
export function accountLabel(configDir) {
  const last = (configDir ?? '').split(/[\\/]/).filter(Boolean).pop()
  return last ?? 'default'
}
