/**
 * El trabajo que Claude deja corriendo en segundo plano, leído de las señales
 * que recibe un mod: el resultado de la llamada que lo lanzó (`tool.call`), el
 * aviso que manda el motor cuando termina (en el texto de un `prompt.submit`) y,
 * para un agente, su estado en `$.agent.list()`. Funciones puras: no lanzan con
 * ningún valor.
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

// Cómo termina un agente (AgentStatus): `completed`, `failed` o `killed`
const AGENT_ENDED = new Set(['completed', 'failed', 'killed'])
// Un aviso: hasta su cierre, o hasta donde empieza otro si le falta el cierre, o hasta el final del texto
const NOTICE = /<task-notification>([\s\S]*?)(?=<\/task-notification>|<task-notification>|$)/g

/**
 * La tarea en segundo plano que lanzó una llamada, o `null` si no lanzó ninguna.
 * `value` es lo que resolvió `await next(e)` en un hook de `tool.call`:
 * `{ ref, result, text }` del motor, o `{ deny }`.
 *
 * Cuenta un `backgroundTaskId`, `taskId` o `task_id` de texto en `value.result`, o
 * el `agentId` de un agente lanzado en segundo plano (`status: 'async_launched'`);
 * `agent` dice si el id es de un agente, el único que `$.agent.list()` conoce.
 *
 * @param {string} toolName La herramienta de la llamada (`e.tool`).
 * @param {unknown} value
 * @returns {{ id: string, agent: boolean } | null}
 */
export function backgroundTaskFrom(toolName, value) {
  if (NOT_LAUNCHERS.has(toolName) || !isRecord(value)) return null
  const result = value.result
  if (!isRecord(result)) return null
  for (const key of ID_KEYS) {
    const id = result[key]
    if (isId(id)) return { id: id.trim(), agent: false }
  }
  const agentId = result.agentId
  return result.status === 'async_launched' && isId(agentId) ? { id: agentId.trim(), agent: true } : null
}

/**
 * El id y el estado de cada `<task-notification>` del texto, en orden; los que no
 * traen `<task-id>` se saltan. `status` es `null` cuando el aviso no trae
 * `<status>`. El motor puede pegar varios avisos, o meterlos en el mensaje del
 * dueño dentro de un recordatorio: se leen todos, vengan de donde vengan (R27).
 *
 * @param {string} text
 * @returns {{ id: string, status: string | null }[]}
 */
export function parseTaskNotifications(text) {
  if (typeof text !== 'string') return []
  const notices = []
  for (const [, block = ''] of text.matchAll(NOTICE)) {
    const id = /<task-id>([^<]*)<\/task-id>/.exec(block)?.[1]?.trim()
    if (id === undefined || id === '') continue
    const status = /<status>([^<]*)<\/status>/.exec(block)?.[1]?.trim()
    notices.push({ id, status: status === undefined ? null : status })
  }
  return notices
}

/**
 * Si el estado de un agente en `$.agent.list()` dice que terminó. Que un agente
 * ya no aparezca en la lista no lo dice: el motor lo quita segundos después.
 *
 * @param {unknown} status
 * @returns {boolean}
 */
export function isEndedAgentStatus(status) {
  return typeof status === 'string' && AGENT_ENDED.has(status)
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
