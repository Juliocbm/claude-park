/**
 * El nombre de una sesión como el de su pestaña: los títulos que Claude Code
 * guarda en el registro de la conversación (JSONL). `/rename` deja una fila
 * `custom-title`; el título automático, una `ai-title`. Las dos se repiten a lo
 * largo del registro, así que el final del archivo suele traer las vigentes.
 */

/** Hasta cuántos caracteres lleva el nombre de una sesión en las listas. */
export const TITLE_MAX = 60

/**
 * @typedef {Object} Titles
 * @property {string|null} custom El último título que puso el dueño.
 * @property {string|null} ai El último título automático.
 */

/**
 * Los últimos títulos de un trozo del registro de la conversación, uno de cada
 * clase. El trozo puede empezar a media línea (se lee solo el final del
 * archivo) y traer líneas rotas: una línea que no es un objeto JSON se salta.
 * Un título que no es texto, o que queda vacío, no cuenta.
 *
 * @param {string} text
 * @returns {Titles}
 */
export function titlesFromTranscript(text) {
  /** @type {Titles} */
  const found = { custom: null, ai: null }
  for (const line of text.split('\n')) {
    // Solo una fila de título puede traer uno: las demás no se analizan
    if (!line.includes('-title')) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row.type === 'custom-title') found.custom = clean(row.customTitle) ?? found.custom
    else if (row.type === 'ai-title') found.ai = clean(row.aiTitle) ?? found.ai
  }
  return found
}

/**
 * Un título en una línea: los espacios y saltos juntos en uno, sin espacios en
 * los extremos, hasta TITLE_MAX caracteres. `null` si no es texto o queda vacío.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function clean(value) {
  if (typeof value !== 'string') return null
  const title = [...value.replace(/\s+/g, ' ').trim()].slice(0, TITLE_MAX).join('').trimEnd()
  return title === '' ? null : title
}
