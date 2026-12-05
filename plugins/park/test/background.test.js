import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backgroundTaskFrom, isEndedAgentStatus, isTerminalStatus, parseTaskNotifications } from '../src/core/background.js'

// Lo que resolvió `await next(e)` en el tool.call de un Bash con run_in_background (sonda real, 2.1.332)
const BASH_BACKGROUND = {
  ref: 1,
  result: { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false, backgroundTaskId: 'bgercgl8q' },
  text: 'Command running in background with ID: bgercgl8q. Output is being written to: C:\\Users\\tester\\tasks\\bgercgl8q.output.'
}

// El texto del prompt.submit (origin task-notification) que llegó al terminar ese comando (sonda real)
const NOTIFICATION = '<task-notification>\n<task-id>bgercgl8q</task-id>\n<tool-use-id>toolu_01EpZVdAdbN4</tool-use-id>\n' +
  '<output-file>C:\\Users\\tester\\tasks\\bgercgl8q.output</output-file>\n<status>completed</status>\n' +
  '<summary>Background command "sleep 20" completed (exit code 0)</summary>\n</task-notification>'

test('backgroundTaskFrom: el Bash en segundo plano de la sonda da su backgroundTaskId, que no es de un agente', () => {
  assert.deepEqual(backgroundTaskFrom('Bash', BASH_BACKGROUND), { id: 'bgercgl8q', agent: false })
})

test('backgroundTaskFrom: un Bash que no quedó en segundo plano no da id', () => {
  const ran = { ref: 1, result: { stdout: 'ok', stderr: '', interrupted: false, isImage: false, noOutputExpected: false }, text: 'ok' }
  assert.equal(backgroundTaskFrom('Bash', ran), null)
})

test('backgroundTaskFrom: un Agent lanzado en segundo plano da su agentId, marcado como de un agente; uno que terminó, no', () => {
  assert.deepEqual(backgroundTaskFrom('Agent', { result: { status: 'async_launched', agentId: 'a1' } }), { id: 'a1', agent: true })
  assert.equal(backgroundTaskFrom('Agent', { ref: 2, result: { status: 'completed', agentId: 'a2', content: [] }, text: 'done' }), null)
})

test('backgroundTaskFrom: cualquier backgroundTaskId, taskId o task_id de texto en el resultado, que no es de un agente', () => {
  assert.deepEqual(backgroundTaskFrom('PowerShell', { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bp1' } }), { id: 'bp1', agent: false })
  assert.deepEqual(backgroundTaskFrom('Workflow', { result: { status: 'async_launched', taskId: 'w1' } }), { id: 'w1', agent: false })
  assert.deepEqual(backgroundTaskFrom('Agent', { result: { status: 'remote_launched', taskId: 'r1' } }), { id: 'r1', agent: false })
  assert.deepEqual(backgroundTaskFrom('mcp__srv__start', { result: { task_id: 't1' } }), { id: 't1', agent: false })
})

test('backgroundTaskFrom: GetTask y TaskStop nombran una tarea que no lanzaron', () => {
  assert.equal(backgroundTaskFrom('GetTask', { result: { taskId: 'm1', status: 'completed', statusMessage: '', createdAt: '', lastUpdatedAt: '' } }), null)
  assert.equal(backgroundTaskFrom('TaskStop', { result: { message: 'stopped', task_id: 'bgercgl8q', task_type: 'local_bash' } }), null)
})

test('backgroundTaskFrom: un valor mal formado da null sin lanzar', () => {
  const values = [null, undefined, 'texto', 42, [], {}, { deny: 'no' }, { result: null }, { result: 'texto' }, { result: [] },
    { result: { backgroundTaskId: 42 } }, { result: { backgroundTaskId: '' } }, { result: { taskId: { id: 'x' } } },
    { result: { status: 'async_launched' } }, { result: { status: 'async_launched', agentId: 7 } }]
  for (const value of values) assert.equal(backgroundTaskFrom('Bash', value), null, JSON.stringify(value))
  assert.deepEqual(backgroundTaskFrom(/** @type {any} */ (undefined), BASH_BACKGROUND), { id: 'bgercgl8q', agent: false })
})

test('parseTaskNotifications: el aviso de la sonda da su id y su estado', () => {
  assert.deepEqual(parseTaskNotifications(NOTIFICATION), [{ id: 'bgercgl8q', status: 'completed' }])
})

test('parseTaskNotifications: sin <status> el estado es null y no es terminal', () => {
  const event = '<task-notification>\n<task-id>mon1</task-id>\n<event>line 12: ready</event>\n</task-notification>'
  assert.deepEqual(parseTaskNotifications(event), [{ id: 'mon1', status: null }])
  assert.equal(isTerminalStatus(parseTaskNotifications(event)[0]?.status ?? null), false)
})

test('parseTaskNotifications: un texto que no es un aviso no da ninguno', () => {
  for (const text of ['hola', '', '<task-id>x</task-id><status>completed</status>', '<task-notification>\n<status>completed</status>\n</task-notification>',
    '<task-notification><task-id> </task-id></task-notification>', /** @type {any} */ (null), /** @type {any} */ (42)]) {
    assert.deepEqual(parseTaskNotifications(text), [], String(text))
  }
})

test('parseTaskNotifications: lee cada aviso del texto, en orden, cada uno con lo suyo (R27)', () => {
  const two = '<task-notification><task-id>a</task-id><summary>x</summary></task-notification>\n' +
    '<task-notification><task-id>b</task-id><status>completed</status></task-notification>'
  assert.deepEqual(parseTaskNotifications(two), [{ id: 'a', status: null }, { id: 'b', status: 'completed' }])
  // lo que va antes del aviso no es suyo
  assert.deepEqual(parseTaskNotifications(`<task-id>z</task-id><status>failed</status>\n${NOTIFICATION}`), [{ id: 'bgercgl8q', status: 'completed' }])
  // un aviso sin cierre termina donde empieza el siguiente: no se lleva el estado de ese
  assert.deepEqual(parseTaskNotifications(`<task-notification><task-id>c</task-id>\n${NOTIFICATION}`), [{ id: 'c', status: null }, { id: 'bgercgl8q', status: 'completed' }])
})

test('parseTaskNotifications: los avisos que llegaron pegados a un mensaje del dueño, dentro de un recordatorio (en vivo, 2026-12-04)', () => {
  const merged = 'listo\n<system-reminder>\nA background agent finished.\n' +
    '<task-notification>\n<task-id>a21e</task-id>\n<tool-use-id>toolu_02</tool-use-id>\n<status>completed</status>\n<summary>Agent "final review" completed</summary>\n</task-notification>\n' +
    '<task-notification>\n<task-id>bg7</task-id>\n<status>killed</status>\n</task-notification>\n</system-reminder>'
  assert.deepEqual(parseTaskNotifications(merged), [{ id: 'a21e', status: 'completed' }, { id: 'bg7', status: 'killed' }])
})

test('isTerminalStatus: completed, failed, killed, stopped, cancelled, timeout y error terminan la tarea', () => {
  for (const status of ['completed', 'failed', 'killed', 'stopped', 'cancelled', 'timeout', 'error', ' Completed ']) {
    assert.equal(isTerminalStatus(status), true, status)
  }
  for (const status of ['running', 'pending', '', 'complete', null]) assert.equal(isTerminalStatus(status), false, String(status))
})

test('isEndedAgentStatus: completed, failed y killed terminan un agente; los demás estados no', () => {
  for (const status of ['completed', 'failed', 'killed']) assert.equal(isEndedAgentStatus(status), true, status)
  for (const status of ['pending', 'running', 'waiting', 'idle', '', undefined, null, 42]) {
    assert.equal(isEndedAgentStatus(/** @type {any} */ (status)), false, String(status))
  }
})
