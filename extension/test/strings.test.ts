import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStrings } from '../src/strings.ts';

test('buildStrings keeps {param} placeholders for the page to fill, in both languages', () => {
  for (const lang of ['en', 'es'] as const) {
    const s = buildStrings(lang);
    assert.ok(s['ext.sent'].includes('{count}'));
    assert.ok(s['ext.confirmRemove'].includes('{n}'));
    assert.notEqual(s['ext.add'], 'ext.add');
  }
  assert.equal(buildStrings('es')['ext.add'], 'Apartar');
});
