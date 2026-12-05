/**
 * El trabajo que Claude deja corriendo en segundo plano, leído de las dos señales
 * que recibe un mod: el resultado de la llamada que lo lanzó (`tool.call`) y el
 * aviso que manda el motor cuando termina (`prompt.submit` con origin
 * `task-notification`). Funciones puras: no lanzan con ningún valor.
 */

// Las claves del resultado que traen el id de lo lanzado: Bash y PowerShell, y Workflow o un agente remoto
const ID_KEYS = ['backgroundTaskId', 'taskId', 'task_id']
// Herramientas cuyo resultado nombra una tarea que no lanzaron: leer una (GetTask) o detenerla (TaskStop)
const NOT_LAUNCHERS = new Set(['GetTask', 'TaskStop'])
// Cómo termina una tarea; un aviso con otro estado, o sin él (un evento de Monitor), no la termina
const TERMINAL = new Set(['completed', 'failed', 'killed', 'stopped', 'cancelled', 'timeout', 'error'])

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** @param {unknown} value @returns {value is string} */
const isId = (value) => typeof value === 'string' && value.trim() !== ''

/**
 * El id de la tarea en segundo plano que lanzó una llamada, o `null` si no lanzó
 * ninguna. `value` es lo que resolvió `await next(e)` en un hook de `tool.call`:
 * `{ ref, result, text }` del motor, o `{ deny }`.
 *
 * Cuenta un `backgroundTaskId`, `taskId` o `task_id` de texto en `value.result`, o
 * el `agentId` de un agente lanzado en segundo plano (`status: 'async_launched'`).
 *
 * @param {string} toolName La herramienta de la llamada (`e.tool`).
 * @param {unknown} value
 * @returns {string | null}
 */
export function backgroundIdFrom(toolName, value) {
  if (NOT_LAUNCHERS.has(toolName) || !isRecord(value)) return null
  const result = value.result
  if (!isRecord(result)) return null
  for (const key of ID_KEYS) {
    const id = result[key]
    if (isId(id)) return id.trim()
  }
  const agentId = result.agentId
  return result.status === 'async_launched' && isId(agentId) ? agentId.trim() : null
}

/**
 * El id y el estado del primer `<task-notification>` del texto, o `null` si no
 * hay uno con `<task-id>`. `status` es `null` cuando el aviso no trae `<status>`.
 *
 * @param {string} text
 * @returns {{ id: string, status: string | null } | null}
 */
export function parseTaskNotification(text) {
  if (typeof text !== 'string') return null
  const block = /<task-notification>([\s\S]*?)(?:<\/task-notification>|$)/.exec(text)?.[1]
  if (block === undefined) return null
  const id = /<task-id>([^<]*)<\/task-id>/.exec(block)?.[1]?.trim()
  if (id === undefined || id === '') return null
  const status = /<status>([^<]*)<\/status>/.exec(block)?.[1]?.trim()
  return { id, status: status === undefined ? null : status }
}

/**
 * Si el estado de un aviso dice que la tarea terminó.
 *
 * @param {string | null} status
 * @returns {boolean}
 */
export function isTerminalStatus(status) {
  return typeof status === 'string' && TERMINAL.has(status.trim().toLowerCase())
}
