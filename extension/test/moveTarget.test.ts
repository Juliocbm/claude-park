import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveTarget } from '../src/moveTarget.ts';

const ids = ['a', 'b', 'c'];

test('up from the second row goes before the first', () => {
  assert.deepEqual(moveTarget(ids, 'b', { dir: 'up' }), { before: 'a' });
});
test('up from the first row is a no-op', () => {
  assert.equal(moveTarget(ids, 'a', { dir: 'up' }), null);
});
test('down from the second-to-last row goes to the end', () => {
  assert.deepEqual(moveTarget(ids, 'b', { dir: 'down' }), { before: null });
});
test('down from the first of three goes before the third', () => {
  assert.deepEqual(moveTarget(ids, 'a', { dir: 'down' }), { before: 'c' });
});
test('down from the last row is a no-op', () => {
  assert.equal(moveTarget(ids, 'c', { dir: 'down' }), null);
});
test('dropping onto itself or right after itself is a no-op', () => {
  assert.equal(moveTarget(ids, 'b', { index: 1 }), null);
  assert.equal(moveTarget(ids, 'b', { index: 2 }), null);
});
test('dropping elsewhere gives the id at the insertion index, or null at the end', () => {
  assert.deepEqual(moveTarget(ids, 'a', { index: 2 }), { before: 'c' });
  assert.deepEqual(moveTarget(ids, 'a', { index: 3 }), { before: null });
  assert.deepEqual(moveTarget(ids, 'c', { index: 0 }), { before: 'a' });
});
