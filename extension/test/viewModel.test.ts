import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce } from '../../plugins/park/src/core/events.js';
import { isAlive } from '../../plugins/park/src/core/sessions.js';
import { t } from '../../plugins/park/src/core/i18n.js';
import { buildModel, HANDOFF_LABEL_MS, pendingHandoffs } from '../src/viewModel.ts';
import type { SessionInfo } from '../src/viewModel.ts';

const NOW = 1_000_000;

function session(id: string, over: Partial<SessionInfo> = {}): SessionInfo {
  return { id, name: id, account: 'default', state: 'idle', beat: NOW, ...over };
}

function ev(type: string, id: string, n: number, extra: Record<string, unknown> = {}): any {
  return { v: 1, w: 'x-aaaa', n, at: n, type, id, ...extra };
}

function model(events: any[], sessions: SessionInfo[], over: Record<string, unknown> = {}) {
  const alive = (id: string) => sessions.some((s) => s.id === id && isAlive(s, NOW));
  const { items, sent } = reduce(events, alive);
  return buildModel({ items, sent, sessions, now: NOW, root: '/r', lang: 'en', delivery: null, ...over } as any);
}

test('waiting toward a live busy session shows the waiting label and the state', () => {
  const m = model(
    [ev('add', 'a', 1, { text: 'one\ntwo' }), ev('run', 'a', 2, { target: 's1' })],
    [session('s1', { name: 'api', state: 'busy' })],
  );
  const r = m.rows[0];
  assert.equal(r.n, 1);
  assert.equal(r.status, 'waiting');
  assert.equal(r.statusLabel, t('en', 'ext.waiting', { session: 'api' }));
  assert.equal(r.sessionLabel, `api · ${t('en', 'ext.state.busy')}`);
  assert.equal(r.firstLine, 'one');
  assert.equal(r.canNow, true);
  assert.equal(r.canRun, true);
  assert.equal(r.canCancel, true);
});

test('waiting toward a stale session is pending (core) and can run', () => {
  const m = model(
    [ev('add', 'a', 1, { text: 'x' }), ev('run', 'a', 2, { target: 's1' })],
    [session('s1', { beat: NOW - 60_000 })],
  );
  const r = m.rows[0];
  assert.equal(r.status, 'pending');
  assert.equal(r.canRun, true);
  assert.equal(r.canNow, false);
  assert.equal(r.canCancel, false);
  assert.equal(r.statusLabel, '');
});

test('in-box can cancel but not now or run; non-default account is shown', () => {
  const m = model(
    [ev('add', 'a', 1, { text: 'x' }), ev('run', 'a', 2, { target: 's1' }), ev('in-box', 'a', 3, { session: 's1' })],
    [session('s1', { name: 'web', account: 'work', state: 'idle' })],
  );
  const r = m.rows[0];
  assert.equal(r.status, 'in-box');
  assert.equal(r.statusLabel, t('en', 'ext.inBox', { session: 'web' }));
  assert.equal(r.sessionLabel, `web · ${t('en', 'ext.state.idle')} · work`);
  assert.equal(r.canCancel, true);
  assert.equal(r.canNow, false);
  assert.equal(r.canRun, false);
});

test('pending item shows its related session, closed when absent, using the item data', () => {
  const m = model(
    [ev('add', 'a', 1, { text: 'x', related: { session: 'gone-1234567', name: 'old', account: 'work' } }), ev('add', 'b', 2, { text: 'y' })],
    [],
    { lang: 'es' },
  );
  assert.equal(m.rows[0].sessionLabel, `old · ${t('es', 'ext.state.closed')} · work`);
  assert.equal(m.rows[1].sessionLabel, '');
  assert.equal(m.rows[1].n, 2);
});

test('related session alive uses the record state; no name falls back to a short id', () => {
  const m = model(
    [ev('add', 'a', 1, { text: 'x', related: { session: 'abcdefghijkl', name: '', account: 'default' } })],
    [session('abcdefghijkl', { name: '', state: 'background' })],
  );
  assert.equal(m.rows[0].sessionLabel, `abcdefgh · ${t('en', 'ext.state.background')}`);
});

test('sent: only the 20 most recent, in order, and delivery/title/count pass through', () => {
  const events: any[] = [];
  for (let i = 0; i < 25; i++) {
    events.push(ev('add', `i${i}`, i * 3 + 1, { text: `t${i}` }));
    events.push(ev('run', `i${i}`, i * 3 + 2, { target: 's1' }));
    events.push(ev('sent', `i${i}`, i * 3 + 3, { text: `t${i}`, session: 's1' }));
  }
  const m = model(events, [session('s1')], { delivery: 'box' });
  assert.equal(m.sent.length, 20);
  assert.deepEqual(m.sent.map((s) => s.firstLine), Array.from({ length: 20 }, (_, i) => `t${24 - i}`));
  assert.equal(m.sent[0].canRepark, true);
  assert.equal(m.delivery, 'box');
  assert.equal(m.count, 0);
  assert.equal(m.title, t('en', 'ext.title'));
});

test('no items is empty', () => {
  const m = model([], []);
  assert.equal(m.empty, true);
  assert.equal(m.count, 0);
  assert.deepEqual(m.rows, []);
});

// E4: the window hands an item to a terminal it opened with run { target: 'handoff:<token>' } (W10). No session is
// that target, so the core derives the item pending and clears its target: the label comes from the raw events.
const handed = (at: number, token = 'tok') => [
  ev('add', 'a', 1, { text: 'x', related: { session: 'r1', name: 'rel', account: 'default' } }),
  ev('run', 'a', 2, { target: `handoff:${token}`, at }),
];

test('E4: an item handed to a terminal shows «opening session…» (en/es) until its session claims it', () => {
  const events = handed(NOW - 1000);
  for (const lang of ['en', 'es'] as const) {
    const r = model(events, [], { lang, handoffs: pendingHandoffs(events) }).rows[0];
    assert.equal(r.status, 'pending');
    assert.equal(r.statusLabel, t(lang, 'ext.handoffPending'));
    assert.equal(r.sessionLabel, `rel · ${t(lang, 'ext.state.closed')}`);
    assert.equal(r.canRun, true);
  }
  // the terminal's park plugin writes a run toward its own session
  const claimed = [...events, ev('run', 'a', 3, { target: 's1', at: NOW - 500 })];
  assert.equal(pendingHandoffs(claimed).size, 0);
  const r = model(claimed, [session('s1', { name: 'term' })], { handoffs: pendingHandoffs(claimed) }).rows[0];
  assert.equal(r.status, 'waiting');
  assert.equal(r.statusLabel, t('en', 'ext.waiting', { session: 'term' }));
});

test('E4: past HANDOFF_LABEL_MS the row is plainly pending (a session without the plugin never claims it)', () => {
  const late = handed(NOW - HANDOFF_LABEL_MS);
  assert.equal(model(late, [], { handoffs: pendingHandoffs(late) }).rows[0].statusLabel, '');
  const recent = handed(NOW - HANDOFF_LABEL_MS + 1);
  assert.equal(model(recent, [], { handoffs: pendingHandoffs(recent) }).rows[0].statusLabel, t('en', 'ext.handoffPending'));
  // without the raw data a pending row stays plain
  assert.equal(model(recent, []).rows[0].statusLabel, '');
});

test('E4: pendingHandoffs keeps only unclaimed handoffs, with the time of the latest one', () => {
  const base = handed(100, 'old');
  // ▶ again toward a new terminal: a new token, later
  const again = [...base, ev('run', 'a', 3, { target: 'handoff:new', at: 900 })];
  assert.deepEqual([...pendingHandoffs(again)], [['a', 900]]);
  // cancelled, or re-run toward a session: not a handoff any more
  assert.equal(pendingHandoffs([...base, ev('cancel', 'a', 3, { at: 200 })]).size, 0);
  assert.equal(pendingHandoffs([...base, ev('run', 'a', 3, { target: 's9', at: 200 })]).size, 0);
  // a plain waiting item, and an item that went to a new VS Code session (run + sent)
  assert.equal(pendingHandoffs([ev('add', 'b', 1, { text: 'y' }), ev('run', 'b', 2, { target: 's9' })]).size, 0);
  const vscodeNew = [ev('add', 'c', 1, { text: 'z' }), ev('run', 'c', 2, { target: 'new-vscode' }), ev('sent', 'c', 3, { session: 'new-vscode', text: 'z' })];
  assert.equal(pendingHandoffs(vscodeNew).size, 0);
});
