import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workspaceSlug, normalizeRoot } from '../../plugins/park/src/core/workspace.js';
import { placeFor, newWriter } from '../src/place.ts';

test('placeFor without a folder is null', () => {
  assert.equal(placeFor(undefined, '/home/x', 'linux'), null);
});

test('placeFor on win32 uses the core slug and a forward-slash base', () => {
  const p = placeFor('C:\\Proyectos\\Odentis\\', 'C:\\Users\\x', 'win32');
  assert.ok(p);
  assert.equal(p.slug, workspaceSlug(normalizeRoot('c:/proyectos/odentis', true)));
  assert.equal(p.base, 'C:/Users/x/.park');
  assert.equal(p.root, 'c:/proyectos/odentis');
});

test('placeFor on linux keeps case', () => {
  const p = placeFor('/Work/App/', '/home/x', 'linux');
  assert.ok(p);
  assert.equal(p.root, '/Work/App');
  assert.equal(p.slug, workspaceSlug('/Work/App'));
  assert.equal(p.base, '/home/x/.park');
});

test('newWriter shape', () => {
  assert.match(newWriter(() => 0.5), /^x-[0-9a-z]{8}$/);
  assert.match(newWriter(() => 0), /^x-[0-9a-z]{8}$/);
  assert.match(newWriter(() => 0.999999999), /^x-[0-9a-z]{8}$/);
  assert.match(newWriter(), /^x-[0-9a-z]{8}$/);
});
