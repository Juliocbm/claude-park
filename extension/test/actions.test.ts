import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreFor, toEvent } from '../src/actions.ts';
import { buildModel } from '../src/viewModel.ts';

const item = (id: string, status: 'pending' | 'sent' = 'pending') => ({
  id, text: id, created: 1, edited: null, related: null, status, target: null, now: false,
  sentAt: status === 'sent' ? 5 : null, sentSession: null,
});
const m = buildModel({
  items: [item('a'), item('b')], sent: [item('s', 'sent')], sessions: [], now: 10, root: '', lang: 'en', delivery: null,
});

test('add keeps the text, has a null id and no related', () => {
  assert.deepEqual(toEvent({ type: 'add', text: 'hola' }, m), { type: 'add', id: null, data: { text: 'hola' } });
});
test('add with blank text is null', () => {
  assert.equal(toEvent({ type: 'add', text: '   ' }, m), null);
  assert.equal(toEvent({ type: 'add' }, m), null);
});
test('edit, remove, now and cancel map one to one', () => {
  assert.deepEqual(toEvent({ type: 'edit', id: 'a', text: 'x' }, m), { type: 'edit', id: 'a', data: { text: 'x' } });
  assert.equal(toEvent({ type: 'edit', id: 'a', text: ' ' }, m), null);
  for (const type of ['remove', 'now', 'cancel'] as const) {
    assert.deepEqual(toEvent({ type, id: 'a' }, m), { type, id: 'a', data: {} });
  }
});
test('repark becomes back, also for a sent item', () => {
  assert.deepEqual(toEvent({ type: 'repark', id: 's' }, m), { type: 'back', id: 's', data: {} });
});
test('move to the end and before another item', () => {
  assert.deepEqual(toEvent({ type: 'move', id: 'a', before: null }, m), { type: 'move', id: 'a', data: { before: null } });
  assert.deepEqual(toEvent({ type: 'move', id: 'b', before: 'a' }, m), { type: 'move', id: 'b', data: { before: 'a' } });
  assert.equal(toEvent({ type: 'move', id: 'b', before: 'zzz' }, m), null);
  assert.equal(toEvent({ type: 'move', id: 'b', before: 'b' }, m), null);
});
test('unknown ids, unknown types and run give null', () => {
  assert.equal(toEvent({ type: 'remove', id: 'nope' }, m), null);
  assert.equal(toEvent({ type: 'cancel', id: 42 }, m), null);
  assert.equal(toEvent({ type: 'run', id: 'a' }, m), null);
  assert.equal(toEvent({ type: 'bogus' }, m), null);
});
test('E6: a failed write hands back what the owner wrote: an add as the draft, an edit as the reopened edit', () => {
  assert.deepEqual(restoreFor({ type: 'add', id: null, data: { text: 'idea' } }), { type: 'restoreDraft', text: 'idea' });
  assert.deepEqual(restoreFor({ type: 'edit', id: 'a', data: { text: 'new\ntext' } }), { type: 'restoreEdit', id: 'a', text: 'new\ntext' });
  for (const type of ['remove', 'now', 'cancel', 'back'] as const) assert.equal(restoreFor({ type, id: 'a', data: {} }), null);
  assert.equal(restoreFor({ type: 'move', id: 'a', data: { before: null } }), null);
});
