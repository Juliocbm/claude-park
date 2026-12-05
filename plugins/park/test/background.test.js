import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backgroundIdFrom, isTerminalStatus, parseTaskNotification } from '../src/core/background.js'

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

test('backgroundIdFrom: el Bash en segundo plano de la sonda da su backgroundTaskId', () => {
  assert.equal(backgroundIdFrom('Bash', BASH_BACKGROUND), 'bgercgl8q')
})

test('backgroundIdFrom: un Bash que no quedó en segundo plano no da id', () => {
  const ran = { ref: 1, result: { stdout: 'ok', stderr: '', interrupted: false, isImage: false, noOutputExpected: false }, text: 'ok' }
  assert.equal(backgroundIdFrom('Bash', ran), null)
})

test('backgroundIdFrom: un Agent lanzado en segundo plano da su agentId; uno que terminó, no', () => {
  assert.equal(backgroundIdFrom('Agent', { result: { status: 'async_launched', agentId: 'a1' } }), 'a1')
  assert.equal(backgroundIdFrom('Agent', { ref: 2, result: { status: 'completed', agentId: 'a2', content: [] }, text: 'done' }), null)
})

test('backgroundIdFrom: cualquier backgroundTaskId, taskId o task_id de texto en el resultado', () => {
  assert.equal(backgroundIdFrom('PowerShell', { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bp1' } }), 'bp1')
  assert.equal(backgroundIdFrom('Workflow', { result: { status: 'async_launched', taskId: 'w1' } }), 'w1')
  assert.equal(backgroundIdFrom('Agent', { result: { status: 'remote_launched', taskId: 'r1' } }), 'r1')
  assert.equal(backgroundIdFrom('mcp__srv__start', { result: { task_id: 't1' } }), 't1')
})

test('backgroundIdFrom: GetTask y TaskStop nombran una tarea que no lanzaron', () => {
  assert.equal(backgroundIdFrom('GetTask', { result: { taskId: 'm1', status: 'completed', statusMessage: '', createdAt: '', lastUpdatedAt: '' } }), null)
  assert.equal(backgroundIdFrom('TaskStop', { result: { message: 'stopped', task_id: 'bgercgl8q', task_type: 'local_bash' } }), null)
})

test('backgroundIdFrom: un valor mal formado da null sin lanzar', () => {
  const values = [null, undefined, 'texto', 42, [], {}, { deny: 'no' }, { result: null }, { result: 'texto' }, { result: [] },
    { result: { backgroundTaskId: 42 } }, { result: { backgroundTaskId: '' } }, { result: { taskId: { id: 'x' } } },
    { result: { status: 'async_launched' } }, { result: { status: 'async_launched', agentId: 7 } }]
  for (const value of values) assert.equal(backgroundIdFrom('Bash', value), null, JSON.stringify(value))
  assert.equal(backgroundIdFrom(/** @type {any} */ (undefined), BASH_BACKGROUND), 'bgercgl8q')
})

test('parseTaskNotification: el aviso de la sonda da su id y su estado', () => {
  assert.deepEqual(parseTaskNotification(NOTIFICATION), { id: 'bgercgl8q', status: 'completed' })
})

test('parseTaskNotification: sin <status> el estado es null y no es terminal', () => {
  const event = '<task-notification>\n<task-id>mon1</task-id>\n<event>line 12: ready</event>\n</task-notification>'
  assert.deepEqual(parseTaskNotification(event), { id: 'mon1', status: null })
  assert.equal(isTerminalStatus(parseTaskNotification(event)?.status ?? null), false)
})

test('parseTaskNotification: un texto que no es un aviso da null', () => {
  for (const text of ['hola', '', '<task-id>x</task-id><status>completed</status>', '<task-notification>\n<status>completed</status>\n</task-notification>',
    '<task-notification><task-id> </task-id></task-notification>', /** @type {any} */ (null), /** @type {any} */ (42)]) {
    assert.equal(parseTaskNotification(text), null, String(text))
  }
})

test('parseTaskNotification: lee solo el primer aviso del texto', () => {
  const two = '<task-notification><task-id>a</task-id><summary>x</summary></task-notification>\n' +
    '<task-notification><task-id>b</task-id><status>completed</status></task-notification>'
  assert.deepEqual(parseTaskNotification(two), { id: 'a', status: null })
  // lo que va antes del aviso no es suyo
  assert.deepEqual(parseTaskNotification(`<task-id>z</task-id><status>failed</status>\n${NOTIFICATION}`), { id: 'bgercgl8q', status: 'completed' })
})

test('isTerminalStatus: completed, failed, killed, stopped, cancelled, timeout y error terminan la tarea', () => {
  for (const status of ['completed', 'failed', 'killed', 'stopped', 'cancelled', 'timeout', 'error', ' Completed ']) {
    assert.equal(isTerminalStatus(status), true, status)
  }
  for (const status of ['running', 'pending', '', 'complete', null]) assert.equal(isTerminalStatus(status), false, String(status))
})
