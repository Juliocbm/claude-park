import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCommand } from '../src/core/parse.js'

test('empty arguments are help', () => {
  assert.deepEqual(parseCommand(''), { kind: 'help' })
  assert.deepEqual(parseCommand('   '), { kind: 'help' })
})

test('plain text is a non-ambiguous add', () => {
  assert.deepEqual(parseCommand('  fix the bug  '), { kind: 'add', text: 'fix the bug', ambiguous: false })
})

test('list takes nothing else', () => {
  assert.deepEqual(parseCommand('list'), { kind: 'list' })
  assert.deepEqual(parseCommand('list all'), { kind: 'add', text: 'list all', ambiguous: true })
})

test('run: nothing or an integer >= 1', () => {
  assert.deepEqual(parseCommand('run'), { kind: 'run' })
  assert.deepEqual(parseCommand('run 3'), { kind: 'run', n: 3 })
  assert.deepEqual(parseCommand('run 0'), { kind: 'bad', usage: 'run' })
  assert.deepEqual(parseCommand('run 1 2'), { kind: 'bad', usage: 'run' })
  assert.deepEqual(parseCommand('run the tests'), { kind: 'add', text: 'run the tests', ambiguous: true })
})

test('now, cancel, rm, up: one integer >= 1', () => {
  for (const kind of ['now', 'cancel', 'rm', 'up']) {
    assert.deepEqual(parseCommand(`${kind} 2`), { kind, n: 2 })
    assert.deepEqual(parseCommand(`${kind} 0`), { kind: 'bad', usage: kind })
    assert.deepEqual(parseCommand(`${kind} 1 2`), { kind: 'bad', usage: kind })
    assert.deepEqual(parseCommand(kind), { kind: 'add', text: kind, ambiguous: true })
    assert.deepEqual(parseCommand(`${kind} abc`), { kind: 'add', text: `${kind} abc`, ambiguous: true })
  }
})

test('foco 4: rm 0 and mv 2 are bad; rm abc is an ambiguous add', () => {
  assert.deepEqual(parseCommand('rm 0'), { kind: 'bad', usage: 'rm' })
  assert.deepEqual(parseCommand('mv 2'), { kind: 'bad', usage: 'mv' })
  assert.deepEqual(parseCommand('rm abc'), { kind: 'add', text: 'rm abc', ambiguous: true })
})

test('non-integers are not numbers to accept', () => {
  assert.deepEqual(parseCommand('rm -1'), { kind: 'add', text: 'rm -1', ambiguous: true })
  assert.deepEqual(parseCommand('rm 1.5'), { kind: 'add', text: 'rm 1.5', ambiguous: true })
  assert.deepEqual(parseCommand('rm 2x'), { kind: 'add', text: 'rm 2x', ambiguous: true })
})

test('edit: integer >= 1 and non-empty text', () => {
  assert.deepEqual(parseCommand('edit 2 nuevo texto'), { kind: 'edit', n: 2, text: 'nuevo texto' })
  assert.deepEqual(parseCommand('edit 2   a  b  '), { kind: 'edit', n: 2, text: 'a  b' })
  assert.deepEqual(parseCommand('edit 2'), { kind: 'bad', usage: 'edit' })
  assert.deepEqual(parseCommand('edit 0 x'), { kind: 'bad', usage: 'edit' })
  assert.deepEqual(parseCommand('edit x'), { kind: 'add', text: 'edit x', ambiguous: true })
})

test('mv: two integers >= 1', () => {
  assert.deepEqual(parseCommand('mv 3 1'), { kind: 'mv', n: 3, m: 1 })
  assert.deepEqual(parseCommand('mv 2'), { kind: 'bad', usage: 'mv' })
  assert.deepEqual(parseCommand('mv 0 1'), { kind: 'bad', usage: 'mv' })
  assert.deepEqual(parseCommand('mv 1 2 3'), { kind: 'bad', usage: 'mv' })
  assert.deepEqual(parseCommand('mv 1 x'), { kind: 'bad', usage: 'mv' })
})

test('-- parks the text as is', () => {
  assert.deepEqual(parseCommand('-- list'), { kind: 'add', text: 'list', ambiguous: false })
  assert.deepEqual(parseCommand('--   rm 0  '), { kind: 'add', text: 'rm 0', ambiguous: false })
  assert.deepEqual(parseCommand('--'), { kind: 'help' })
  assert.deepEqual(parseCommand('--force it'), { kind: 'add', text: '--force it', ambiguous: false })
})

test('subcommands are case-sensitive', () => {
  assert.deepEqual(parseCommand('List'), { kind: 'add', text: 'List', ambiguous: false })
})

test('list followed by anything is an ambiguous add, never bad', () => {
  assert.deepEqual(parseCommand('list 5'), { kind: 'add', text: 'list 5', ambiguous: true })
  assert.deepEqual(parseCommand('list 3 things to buy'), { kind: 'add', text: 'list 3 things to buy', ambiguous: true })
})

test('multi-line text is preserved', () => {
  assert.deepEqual(parseCommand('edit 2 a\nb'), { kind: 'edit', n: 2, text: 'a\nb' })
  assert.deepEqual(parseCommand('-- a\nb'), { kind: 'add', text: 'a\nb', ambiguous: false })
  assert.deepEqual(parseCommand('fix\nthe bug'), { kind: 'add', text: 'fix\nthe bug', ambiguous: false })
  assert.deepEqual(parseCommand('rm\n2'), { kind: 'rm', n: 2 })
})
