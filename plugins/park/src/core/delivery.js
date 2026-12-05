/**
 * Decisión de entrega: qué elemento en espera, si alguno, se le entrega a una
 * sesión ahora, y si lo que el dueño envió era ese elemento.
 */

/** @typedef {import('./events.js').Item} Item */

/**
 * @typedef {Object} DeliveryContext
 * @property {boolean} busy La sesión está ocupada.
 * @property {number} background Trabajos en segundo plano en curso.
 * @property {boolean} lastTurnNormal El último turno terminó con normalidad.
 */

/**
 * Elige el elemento que se entrega a la sesión, o `null` si no toca entregar.
 * No entrega si la sesión está ocupada, si el último turno no terminó bien, si
 * ya tiene un elemento en la caja (va uno a la vez), o si hay trabajo en segundo
 * plano y el elemento no es `now`.
 *
 * @param {Item[]} items Elementos en el orden de la pila.
 * @param {string} sessionId
 * @param {DeliveryContext} ctx
 * @returns {Item | null}
 */
export function pickDelivery(items, sessionId, ctx) {
  if (ctx.busy) return null
  if (!ctx.lastTurnNormal) return null
  if (items.some((item) => item.status === 'in-box' && item.target === sessionId)) return null
  return (
    items.find(
      (item) =>
        item.status === 'waiting' &&
        item.target === sessionId &&
        (ctx.background === 0 || item.now),
    ) ?? null
  )
}

/**
 * Indica si lo que el dueño envió corresponde al elemento: su primera línea no
 * vacía (sin espacios al inicio ni al final) debe aparecer dentro del texto
 * enviado. La comparación distingue mayúsculas. Un elemento sin línea no vacía
 * nunca coincide.
 *
 * @param {string} itemText
 * @param {string} submitted
 * @returns {boolean}
 */
export function matchesParked(itemText, submitted) {
  const line = firstLine(itemText)
  if (line === '') return false
  return submitted.includes(line)
}

/**
 * Si la caja tomó el texto de un `$.prompt.fill`: `isFilled`, o `unanswered`, que
 * dice que se le preguntó a una app que no contestó y el texto pudo quedar. Se
 * cuenta como en la caja, para no escribirlo dos veces; otro rechazo (un diálogo,
 * sin caja, un hook) deja el elemento esperando.
 *
 * @param {{ isFilled: boolean, refusal?: string }} filled
 * @returns {boolean}
 */
export function boxTookText(filled) {
  return filled.isFilled || filled.refusal === 'unanswered'
}

/**
 * La primera línea no vacía de un texto, sin espacios al inicio ni al final; `''`
 * si no tiene ninguna.
 *
 * @param {string} text
 * @returns {string}
 */
export function firstLine(text) {
  return (
    text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line !== '') ?? ''
  )
}
