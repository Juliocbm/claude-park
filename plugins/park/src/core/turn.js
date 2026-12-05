/**
 * El estado de turno de la sesión: si está ocupada y si el último turno terminó
 * con normalidad. Funciones puras: los hooks de turno del lazo principal aplican
 * una. (El trabajo en segundo plano lo cuenta el mod aparte, con background.js.)
 */

/**
 * @typedef {Object} TurnState
 * @property {boolean} busy
 * @property {boolean} lastTurnNormal
 */

/** Una sesión nueva (o recién abierta) está libre y sin un turno anormal pendiente. @returns {TurnState} */
export function initialTurn() {
  return { busy: false, lastTurnNormal: true }
}

/** @param {TurnState} s @returns {TurnState} */
export function onTurnStart(s) {
  return { ...s, busy: true, lastTurnNormal: false }
}

/**
 * Solo una respuesta deja el turno normal: tras Esc (`aborted`), un error o un
 * rechazo no se entrega nada hasta que termine bien otro turno.
 *
 * @param {TurnState} s @param {string} reason @returns {TurnState}
 */
export function onTurnComplete(s, reason) {
  return { ...s, busy: false, lastTurnNormal: reason === 'answer' }
}
