import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce } from '../../plugins/park/src/core/events.js';
import { destinationsFor, findClaudeExecutable, isAccountName, isSessionId, openQuery, terminalSpec } from '../src/destinations.ts';

const NOW = 1_000_000;
const root = '/work/app';
const UUID = '0b8f3c1e-1111-4222-8333-444455556666';
const rec = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, state: 'idle' as const, beat: NOW - 1000, root, account: 'default', ...over,
});

test('Foco 4: other workspace and stale beat are not session destinations; closed related is resume', () => {
  const sessions = [
    rec('a'),
    rec('other', { root: '/work/other' }),
    rec('stale', { beat: NOW - 60_000 }),
    rec('nested', { root: '/work/app/sub', beat: NOW - 500 }),
    rec('sibling', { root: '/work/app2' }),
  ];
  const item = { related: { session: UUID, name: 'Gone', account: '.claude-cuenta3' } };
  const d = destinationsFor(item, sessions, NOW, root, 'en');
  assert.deepEqual(d.map((x) => x.kind), ['resume', 'session', 'session', 'newVscode', 'newTerminal']);
  assert.deepEqual(d.filter((x) => x.kind === 'session').map((x) => (x as { id: string }).id), ['nested', 'a']);
  assert.deepEqual(d[0], { kind: 'resume', id: UUID, account: '.claude-cuenta3', label: 'Reopen Gone and continue it' });
});

test('exact order with an open related session first', () => {
  const sessions = [rec('a', { beat: NOW - 4000 }), rec('rel', { beat: NOW - 9000 }), rec('b', { beat: NOW - 100 })];
  const d = destinationsFor({ related: { session: 'rel', name: 'rel', account: 'default' } }, sessions, NOW, root, 'es');
  assert.deepEqual(d.map((x) => (x.kind === 'session' ? x.id : x.kind)), ['rel', 'b', 'a', 'newVscode', 'newTerminal']);
  assert.equal(d[0].label, 'Sesión relacionada: rel');
});

test('without related: open sessions then the two new ones', () => {
  const d = destinationsFor({ related: null }, [rec('a')], NOW, root, 'en');
  assert.deepEqual(d.map((x) => x.kind), ['session', 'newVscode', 'newTerminal']);
});

const NASTY = 'a "b" & c | d; e\nf';

test('Foco 5: terminal text is a single shellArgs element', () => {
  const s = terminalSpec('new', NASTY, { home: 'C:/Users/x', root, claudePath: 'C:\\x\\claude.exe' });
  assert.deepEqual(s.shellArgs, ['--', NASTY]);
  assert.equal(s.shellPath, 'C:\\x\\claude.exe');
  assert.equal(s.cwd, root);
  assert.deepEqual(s.env, { CLAUDE_CONFIG_DIR: null });
});

test('W7: texts starting with - stay one element after --', () => {
  const o = { id: UUID, home: 'C:/Users/x', root, claudePath: '/c' };
  for (const text of ['- revisar X', '--dangerously-skip-permissions', '-p']) {
    assert.deepEqual(terminalSpec('new', text, o).shellArgs, ['--', text]);
    assert.deepEqual(terminalSpec('resume', text, o).shellArgs, ['-r', UUID, '--', text]);
  }
});

test('W6: openQuery round-trips through URLSearchParams', () => {
  for (const text of [NASTY, 'a&b=c', 'x+y', '100%41', '50% 100%', 'l1\nl2\r\nl3', '- x', 'ñ é 😀']) {
    assert.equal(new URLSearchParams(openQuery(text)).get('prompt'), text);
    const q = new URLSearchParams(openQuery(text, UUID));
    assert.equal(q.get('prompt'), text);
    assert.equal(q.get('session'), UUID);
  }
});

test('ids and accounts are validated', () => {
  assert.ok(isSessionId(UUID));
  for (const bad of ['', 'abc', 'x'.repeat(10), '../../etc/passwd', 5, null, undefined, `${UUID} --x`]) {
    assert.equal(isSessionId(bad), false);
  }
  assert.ok(isAccountName('.claude-cuenta3'));
  for (const bad of ['', '.', '..', 'a/b', 'a\\b', '../x', 7, null]) assert.equal(isAccountName(bad), false);
});

test('no resume option for a bad session id or account (a non-string never throws)', () => {
  const kinds = (related: unknown) => destinationsFor({ related } as never, [], NOW, root, 'en').map((x) => x.kind);
  assert.deepEqual(kinds({ session: 'not-a-uuid', name: 'n', account: 'default' }), ['newVscode', 'newTerminal']);
  assert.deepEqual(kinds({ session: UUID, name: 'n', account: '../evil' }), ['newVscode', 'newTerminal']);
  assert.deepEqual(kinds({ session: 5, name: 'n', account: 'default' }), ['newVscode', 'newTerminal']);
  assert.deepEqual(kinds({ session: UUID, name: 'n', account: 'default' }), ['resume', 'newVscode', 'newTerminal']);
});

test('findClaudeExecutable', () => {
  const has = (set: string[]) => (p: string) => set.includes(p);
  const pathEnv = 'C:\\a;C:\\b;C:\\npm';
  assert.equal(
    findClaudeExecutable(pathEnv, 'win32', has(['C:\\a\\claude.cmd', 'C:\\b\\claude.exe'])),
    'C:\\b\\claude.exe',
  );
  assert.equal(findClaudeExecutable(pathEnv, 'win32', has(['C:\\a\\claude.cmd', 'C:\\npm\\claude.bat', 'C:\\npm\\claude'])), null);
  assert.equal(findClaudeExecutable('/bin:/usr/bin', 'linux', has(['/usr/bin/claude'])), '/usr/bin/claude');
  assert.equal(findClaudeExecutable('', 'linux', () => true), null);
});

test('terminalSpec resume: args and CLAUDE_CONFIG_DIR', () => {
  const o = { id: 'abc', account: '.claude-cuenta3', home: 'C:/Users/x', root, claudePath: '/c' };
  const s = terminalSpec('resume', 't', o);
  assert.deepEqual(s.shellArgs, ['-r', 'abc', '--', 't']);
  assert.deepEqual(s.env, { CLAUDE_CONFIG_DIR: 'C:/Users/x/.claude-cuenta3' });
  assert.deepEqual(terminalSpec('resume', 't', { ...o, account: 'default' }).env, { CLAUDE_CONFIG_DIR: null });
});

test('two-event outcome: run(synthetic) then sent leaves the item in sent, not items', () => {
  const add = { type: 'add', id: 'i1', n: 1, at: 1, w: 'w', text: 'hi' };
  const run = { type: 'run', id: 'i1', n: 2, at: 2, w: 'w', target: 'new-vscode' };
  const sent = { type: 'sent', id: 'i1', n: 3, at: 3, w: 'w', session: 'new-vscode', text: 'hi' };
  const r = reduce([add, run, sent] as never, () => false);
  assert.equal(r.items.length, 0);
  assert.equal(r.sent.length, 1);
  assert.equal(reduce([add, sent] as never, () => false).sent.length, 0); // why the run comes first
});

test('two-event outcome from waiting too (same timestamp)', () => {
  const add = { type: 'add', id: 'i1', n: 1, at: 1, w: 'w', text: 'hi' };
  const wait = { type: 'run', id: 'i1', n: 2, at: 2, w: 'w', target: 'some-session' };
  const run = { type: 'run', id: 'i1', n: 3, at: 5, w: 'w', target: 'new-terminal' };
  const sent = { type: 'sent', id: 'i1', n: 4, at: 5, w: 'w', session: 'new-terminal', text: 'hi' };
  const r = reduce([add, wait, run, sent] as never, () => false);
  assert.equal(r.items.length, 0);
  assert.equal(r.sent[0].sentSession, 'new-terminal');
});
