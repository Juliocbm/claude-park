import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t as coreT } from '../../plugins/park/src/core/i18n.js';
import { render, escapeHtml, reopenEdit } from '../src/render.ts';
import type { Model, Row } from '../src/viewModel.ts';

const t = (key: string, params?: Record<string, string | number>) => coreT('en', key, params);

function row(over: Partial<Row> = {}): Row {
  return {
    n: 1, id: 'a', text: 'one', firstLine: 'one', status: 'pending', statusLabel: '', sessionLabel: '',
    canRun: true, canNow: false, canCancel: false, canEdit: true, ...over,
  };
}
function model(rows: Row[], over: Partial<Model> = {}): Model {
  return { title: 'Park', rows, sent: [], count: rows.length, delivery: null, empty: rows.length === 0, ...over };
}

test('escapeHtml replaces the five special characters', () => {
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('hostile item text is escaped, in the row and in the edit textarea', () => {
  const evil1 = '<img src=x onerror=alert(1)>';
  const evil2 = '</textarea><script>x</script>';
  const rows = [row({ id: 'a', text: evil1, firstLine: evil1 }), row({ n: 2, id: 'b', text: evil2, firstLine: evil2 })];
  const out = render(model(rows), t, { editing: { b: evil2 } });
  assert.ok(out.includes('&lt;img'));
  assert.ok(out.includes('&lt;/textarea&gt;'));
  assert.ok(!out.includes('<img'));
  assert.ok(!out.includes('<script'));
  assert.equal(out.split('</textarea>').length - 1, 1, 'only the template closes the textarea');
});

test('hostile ids, session labels and sent lines are escaped', () => {
  const evil = '"><script>y</script>';
  const out = render(
    model([row({ id: evil, sessionLabel: evil, statusLabel: evil })], {
      sent: [{ id: evil, firstLine: evil, sentAt: 1, canRepark: true }],
    }),
    t,
    { sentOpen: true },
  );
  assert.ok(!out.includes('<script'));
  assert.ok(!out.includes('"><script'));
  assert.ok(out.includes('&quot;&gt;&lt;script'));
});

test('a multi-line text shows only firstLine in the row and the full text in the editor', () => {
  const r = row({ text: 'first\nsecond <b>', firstLine: 'first' });
  const shown = render(model([r]), t);
  assert.ok(shown.includes('first'));
  assert.ok(!shown.includes('second'));
  const edit = render(model([r]), t, { editing: { a: r.text } });
  assert.ok(edit.includes('first\nsecond &lt;b&gt;'));
  assert.ok(edit.includes('Save') && edit.includes('Discard'));
});

test('empty model shows ext.empty', () => {
  assert.ok(render(model([]), t).includes(escapeHtml(t('ext.empty'))));
});

test('actions follow the can* flags', () => {
  const pending = render(model([row()]), t);
  assert.ok(!pending.includes('data-action="now"'));
  assert.ok(!pending.includes('data-action="cancel"'));
  assert.ok(pending.includes('data-action="run"'));
  const waiting = render(model([row({ status: 'waiting', canNow: true, canCancel: true })]), t);
  assert.ok(waiting.includes('data-action="now"'));
  assert.ok(waiting.includes('data-action="cancel"'));
  const noRun = render(model([row({ canRun: false, canEdit: false })]), t);
  assert.ok(!noRun.includes('data-action="run"'));
  assert.ok(!noRun.includes('data-action="edit"'));
});

test('confirmation, sent section and delivery footer', () => {
  const m = model([row()], { delivery: 'box', sent: [{ id: 's', firstLine: 'old', sentAt: 1, canRepark: true }] });
  const out = render(m, t, { confirming: 'a', sentOpen: true });
  assert.ok(out.includes('Remove item #1?'));
  assert.ok(out.includes('Sent (1)') && out.includes('data-action="repark"'));
  assert.ok(out.includes(escapeHtml(t('ext.delivery.box'))));
  const closed = render(m, t);
  assert.ok(!closed.includes('data-action="repark"'));
  assert.ok(!render(model([row()]), t).includes('class="delivery"'));
});

test('a leading newline in an item text survives in the edit textarea', () => {
  const r = row({ text: '\nlater', firstLine: 'later' });
  const out = render(model([r]), t, { editing: { a: r.text } });
  // The HTML parser drops one newline right after <textarea>: the template emits its own, so the data newline stays.
  assert.ok(out.includes('rows="4">\n\nlater</textarea>'));
});

test('remove confirmation dismisses with Cancel; Park again is a text button', () => {
  const m = model([row()], { sent: [{ id: 's', firstLine: 'old', sentAt: 1, canRepark: true }] });
  const out = render(m, t, { confirming: 'a', sentOpen: true });
  assert.ok(/data-action="cancel-remove"[^>]*>Cancel</.test(out));
  assert.ok(/data-action="repark"[^>]*>Park again</.test(out));
});

test('E6: a failed save reopens the inline edit with what the owner wrote, unless that edit is open again', () => {
  const ui: { editing?: Record<string, string> } = {};
  reopenEdit(ui, 'a', 'what I wrote');
  assert.deepEqual(ui.editing, { a: 'what I wrote' });
  const out = render(model([row()]), t, ui);
  assert.ok(out.includes('<textarea class="edit" data-id="a"'));
  assert.ok(out.includes('what I wrote</textarea>'));
  // the owner reopened the edit and is typing: that is kept
  const typing = { editing: { a: 'typing now' } };
  reopenEdit(typing, 'a', 'what I wrote');
  assert.deepEqual(typing.editing, { a: 'typing now' });
});

test('E7: the now button reads its name and carries the explanation as its tooltip', () => {
  const out = render(model([row({ status: 'waiting', canNow: true })]), t);
  const button = /<button[^>]*data-action="now"[^>]*>([^<]*)<\/button>/.exec(out);
  assert.ok(button, out);
  assert.equal(button[1], 'Run now');
  assert.ok(button[0].includes(`title="${escapeHtml(t('ext.nowHint'))}"`), button[0]);
});
