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

test('E7: the stop-waiting button is named as in the spec and the READMEs, with a tooltip that explains it', () => {
  assert.equal(buildStrings('en')['ext.now'], 'Run now');
  assert.equal(buildStrings('es')['ext.now'], 'Lanzar ya');
  for (const lang of ['en', 'es'] as const) {
    const hint = buildStrings(lang)['ext.nowHint'];
    assert.ok(hint !== undefined && hint !== 'ext.nowHint', lang);
  }
  assert.match(buildStrings('en')['ext.nowHint'], /background/);
  assert.match(buildStrings('es')['ext.nowHint'], /segundo plano/);
});
