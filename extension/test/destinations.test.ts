import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce } from '../../plugins/park/src/core/events.js';
import {
  destinationsFor,
  findClaudeExecutable,
  handoffTarget,
  isAccountName,
  isSessionId,
  newHandoffToken,
  openQuery,
  terminalSpec,
  usableDestinations,
} from '../src/destinations.ts';

const NOW = 1_000_000;
const root = '/work/app';
const UUID = '0b8f3c1e-1111-4222-8333-444455556666';
const rec = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, state: 'idle' as const, beat: NOW - 1000, root, account: 'default', ...over,
});

test('Foco 4 / E5: another workspace, a subfolder and a stale beat are not session destinations; closed related is resume', () => {
  const sessions = [
    rec('a'),
    rec('other', { root: '/work/other' }),
    rec('stale', { beat: NOW - 60_000 }),
    rec('nested', { root: '/work/app/sub', beat: NOW - 500 }),
    rec('sibling', { root: '/work/app2' }),
  ];
  const item = { related: { session: UUID, name: 'Gone', account: '.claude-cuenta3' } };
  const d = destinationsFor(item, sessions, NOW, root, 'en');
  assert.deepEqual(d.map((x) => x.kind), ['resume', 'session', 'newVscode', 'newTerminal']);
  // E5: a session that started in a subfolder reads its own pile, so it would never see the run
  assert.deepEqual(d.filter((x) => x.kind === 'session').map((x) => (x as { id: string }).id), ['a']);
  assert.deepEqual(d[0], { kind: 'resume', id: UUID, account: '.claude-cuenta3', label: 'Reopen Gone and continue it' });
});

test('E5: on Windows a session root matches the workspace root whatever its case and separators, never a subfolder', () => {
  const sessions = [
    rec('same', { root: 'C:\\Work\\App\\' }),
    rec('sub', { root: 'C:\\Work\\App\\sub', beat: NOW - 500 }),
  ];
  const d = destinationsFor({ related: null }, sessions, NOW, 'c:/work/app', 'en', true);
  assert.deepEqual(d.map((x) => (x.kind === 'session' ? x.id : x.kind)), ['same', 'newVscode', 'newTerminal']);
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

const TOKEN = 'k3j9x0a1b2c3d4e5';

test('W10: a new terminal session starts with no arguments; the handoff token goes in env', () => {
  const s = terminalSpec('new', { handoff: TOKEN, home: 'C:/Users/x', root, claudePath: 'C:\\x\\claude.exe' });
  assert.deepEqual(s.shellArgs, []);
  assert.equal(s.shellPath, 'C:\\x\\claude.exe');
  assert.equal(s.cwd, root);
  assert.deepEqual(s.env, { CLAUDE_CONFIG_DIR: null, PARK_HANDOFF: TOKEN });
});

test('W10: the token is in env and never in shellArgs (new and resume)', () => {
  const o = { id: UUID, account: '.claude-cuenta3', handoff: TOKEN, home: 'C:/Users/x', root, claudePath: '/c' };
  for (const kind of ['new', 'resume'] as const) {
    const s = terminalSpec(kind, o);
    assert.equal(s.env.PARK_HANDOFF, TOKEN, kind);
    assert.ok(!s.shellArgs.some((arg) => arg.includes(TOKEN)), kind);
    assert.ok(!s.shellArgs.includes('--'), kind);
  }
});

test('W10: handoff tokens are 16 base-36 characters and the target is handoff:<token>', () => {
  for (const random of [() => 0, () => 0.5, () => 0.999999999, Math.random]) {
    assert.match(newHandoffToken(random), /^[0-9a-z]{16}$/);
  }
  assert.notEqual(newHandoffToken(), newHandoffToken());
  assert.equal(handoffTarget(TOKEN), `handoff:${TOKEN}`);
});

test('W10: a handoff run alone keeps the item in the pile: pending for every reader until a session claims it', () => {
  const add = { type: 'add', id: 'i1', n: 1, at: 1, w: 'w', text: NASTY };
  const handoff = { type: 'run', id: 'i1', n: 2, at: 2, w: 'w', target: handoffTarget(TOKEN) };
  const alive = (id: string) => id === 's9';
  const before = reduce([add, handoff] as never, alive);
  assert.deepEqual(before.items.map((i) => [i.status, i.target]), [['pending', null]]);
  assert.equal(before.sent.length, 0);
  // the session that started with the token writes a run toward itself
  const claim = { type: 'run', id: 'i1', n: 0, at: 3, w: 's-s9-abcd1234', target: 's9' };
  const after = reduce([add, handoff, claim] as never, alive);
  assert.deepEqual(after.items.map((i) => [i.status, i.target, i.text]), [['waiting', 's9', NASTY]]);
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
  assert.ok(isSessionId(UUID.toUpperCase()));
  for (const bad of ['', 'abc', 'x'.repeat(10), '../../etc/passwd', 5, null, undefined, `${UUID} --x`]) {
    assert.equal(isSessionId(bad), false);
  }
  // E1: only a canonical UUID (8-4-4-4-12 hex): never an option-looking or dash-only value on a command line
  const hex32 = UUID.replace(/-/g, '');
  const bads = [
    '--------', '-'.repeat(36), `-${UUID.slice(1)}`, '--resume', 'deadbeef', hex32, `${UUID}a`, `a${UUID}`, `${UUID}\n`,
    UUID.replace(/-/g, '_'), `${hex32.slice(0, 8)}-${hex32.slice(8)}`, UUID.replace('-', ''),
  ];
  for (const bad of bads) {
    assert.equal(isSessionId(bad), false, JSON.stringify(bad));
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

test('terminalSpec resume: only -r <id>, CLAUDE_CONFIG_DIR and the token', () => {
  const o = { id: 'abc', account: '.claude-cuenta3', handoff: TOKEN, home: 'C:/Users/x', root, claudePath: '/c' };
  const s = terminalSpec('resume', o);
  assert.deepEqual(s.shellArgs, ['-r', 'abc']);
  assert.deepEqual(s.env, { CLAUDE_CONFIG_DIR: 'C:/Users/x/.claude-cuenta3', PARK_HANDOFF: TOKEN });
  assert.deepEqual(terminalSpec('resume', { ...o, account: 'default' }).env, { CLAUDE_CONFIG_DIR: null, PARK_HANDOFF: TOKEN });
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
  const run = { type: 'run', id: 'i1', n: 3, at: 5, w: 'w', target: 'new-vscode' };
  const sent = { type: 'sent', id: 'i1', n: 4, at: 5, w: 'w', session: 'new-vscode', text: 'hi' };
  const r = reduce([add, wait, run, sent] as never, () => false);
  assert.equal(r.items.length, 0);
  assert.equal(r.sent[0].sentSession, 'new-vscode');
});

test('E3: the VS Code link needs the Claude Code extension; terminal options need a native claude', () => {
  const item = { related: { session: UUID, name: 'Gone', account: 'default' } };
  const all = destinationsFor(item, [rec('a')], NOW, root, 'en');
  assert.deepEqual(all.map((x) => x.kind), ['resume', 'session', 'newVscode', 'newTerminal']);
  const kinds = (can: { terminal: boolean; vscodeLink: boolean }) => usableDestinations(all, can).map((x) => x.kind);
  assert.deepEqual(kinds({ terminal: true, vscodeLink: true }), ['resume', 'session', 'newVscode', 'newTerminal']);
  // no Claude Code extension: openExternal would still resolve true and the item would go to Sent with no session
  assert.deepEqual(kinds({ terminal: true, vscodeLink: false }), ['resume', 'session', 'newTerminal']);
  // no native claude: resume falls back to the link
  assert.deepEqual(kinds({ terminal: false, vscodeLink: true }), ['resume', 'session', 'newVscode']);
  // neither: only the open sessions (their own park plugin delivers)
  assert.deepEqual(kinds({ terminal: false, vscodeLink: false }), ['session']);
});
