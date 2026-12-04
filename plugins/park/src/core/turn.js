/**
 * El estado de turno de la sesión: ocupada, tareas en segundo plano y si el último
 * turno terminó con normalidad. Funciones puras: cada hook del mod aplica una.
 *
 * `turn.complete` y `classic.Stop` no tienen un orden documentado, así que
 * `lastTurnNormal` sube solo con el Stop del turno (que trae también sus tareas en
 * segundo plano) y baja al empezar un turno o al terminar uno que no fue una respuesta.
 */

/**
 * @typedef {Object} TurnState
 * @property {boolean} busy
 * @property {number} background
 * @property {boolean} lastTurnNormal
 */

/** Una sesión nueva (o recién abierta) está libre y sin un turno anormal pendiente. @returns {TurnState} */
export function initialTurn() {
  return { busy: false, background: 0, lastTurnNormal: true }
}

/** @param {TurnState} s @returns {TurnState} */
export function onTurnStart(s) {
  return { ...s, busy: true, lastTurnNormal: false }
}

/** @param {TurnState} s @param {string} reason @returns {TurnState} */
export function onTurnComplete(s, reason) {
  return { ...s, busy: false, lastTurnNormal: reason === 'answer' ? s.lastTurnNormal : false }
}

/** @param {TurnState} s @param {number} backgroundTasks @returns {TurnState} */
export function onStop(s, backgroundTasks) {
  return { ...s, background: backgroundTasks, lastTurnNormal: true }
}
