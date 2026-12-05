import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce } from '../../plugins/park/src/core/events.js';
import { destinationsFor, findClaudeExecutable, terminalSpec, vscodeOpenUri } from '../src/destinations.ts';

const NOW = 1_000_000;
const root = '/work/app';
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
  const item = { related: { session: 'gone', name: 'Gone', account: '.claude-cuenta3' } };
  const d = destinationsFor(item, sessions, NOW, root, 'en');
  assert.deepEqual(d.map((x) => x.kind), ['resume', 'session', 'session', 'newVscode', 'newTerminal']);
  assert.deepEqual(d.filter((x) => x.kind === 'session').map((x) => (x as { id: string }).id), ['nested', 'a']);
  assert.deepEqual(d[0], { kind: 'resume', id: 'gone', account: '.claude-cuenta3', label: 'Reopen Gone and continue it' });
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
  assert.deepEqual(s.shellArgs, [NASTY]);
  assert.equal(s.shellPath, 'C:\\x\\claude.exe');
  assert.equal(s.env, undefined);
});

test('Foco 5: vscodeOpenUri round-trips and honours the scheme', () => {
  const u = vscodeOpenUri('vscode', NASTY);
  assert.equal(decodeURIComponent(u.split('prompt=')[1]), NASTY);
  assert.ok(vscodeOpenUri('vscode-insiders', 't').startsWith('vscode-insiders://anthropic.claude-code/open?prompt='));
  assert.equal(vscodeOpenUri('vscode', 't', 'abc'), 'vscode://anthropic.claude-code/open?session=abc&prompt=t');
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
  assert.deepEqual(s.shellArgs, ['-r', 'abc', 't']);
  assert.deepEqual(s.env, { CLAUDE_CONFIG_DIR: 'C:/Users/x/.claude-cuenta3' });
  assert.equal(terminalSpec('resume', 't', { ...o, account: 'default' }).env, undefined);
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
