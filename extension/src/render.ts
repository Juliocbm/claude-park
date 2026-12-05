import type { Model, Row, SentRow } from './viewModel.ts';

export type T = (key: string, params?: Record<string, string | number>) => string;

/** View state that lives in the page, not in the data. */
export interface Ui {
  /** Open inline edits: item id -> current draft text. */
  editing?: Record<string, string>;
  /** The item whose removal awaits confirmation. */
  confirming?: string | null;
  sentOpen?: boolean;
}

/** The host could not save an edit: reopen it with that text, unless the owner already reopened that item's edit. */
export function reopenEdit(ui: Ui, id: string, text: string): void {
  ui.editing ??= {};
  if (!Object.hasOwn(ui.editing, id)) ui.editing[id] = text;
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function button(action: string, id: string, label: string, glyph: string): string {
  const l = escapeHtml(label);
  return `<button class="icon" data-action="${action}" data-id="${escapeHtml(id)}" title="${l}" aria-label="${l}">${glyph}</button>`;
}

function renderRow(row: Row, t: T, ui: Ui): string {
  const id = escapeHtml(row.id);
  const classes = `row status-${escapeHtml(row.status)}`;
  if (ui.editing && Object.hasOwn(ui.editing, row.id)) {
    return `<li class="${classes} editing" data-id="${id}">
<span class="n">${row.n}</span>
<div class="body"><textarea class="edit" data-id="${id}" rows="4">
${escapeHtml(ui.editing[row.id])}</textarea>
<div class="actions"><button data-action="save" data-id="${id}">${escapeHtml(t('ext.save'))}</button>
<button class="secondary" data-action="discard" data-id="${id}">${escapeHtml(t('ext.discard'))}</button></div></div>
</li>`;
  }
  const meta = [row.statusLabel, row.sessionLabel !== row.statusLabel ? row.sessionLabel : '']
    .filter((s) => s !== '')
    .map((s) => `<div class="meta">${escapeHtml(s)}</div>`)
    .join('');
  let buttons = '';
  if (row.canRun) buttons += button('run', row.id, t('ext.run'), '▶');
  if (row.canEdit) buttons += button('edit', row.id, t('ext.edit'), '✎');
  buttons += button('remove', row.id, t('ext.remove'), '✕');
  let extra = '';
  if (row.canNow) {
    const hint = escapeHtml(t('ext.nowHint'));
    extra += `<button class="secondary" data-action="now" data-id="${id}" title="${hint}">${escapeHtml(t('ext.now'))}</button>`;
  }
  if (row.canCancel) extra += `<button class="secondary" data-action="cancel" data-id="${id}">${escapeHtml(t('ext.cancel'))}</button>`;
  const confirm =
    ui.confirming === row.id
      ? `<div class="confirm"><span>${escapeHtml(t('ext.confirmRemove', { n: row.n }))}</span>
<button data-action="confirm-remove" data-id="${id}">${escapeHtml(t('ext.remove'))}</button>
<button class="secondary" data-action="cancel-remove" data-id="${id}">${escapeHtml(t('ext.cancel'))}</button></div>`
      : '';
  return `<li class="${classes}" data-id="${id}" draggable="true" tabindex="0">
<span class="n">${row.n}</span>
<div class="body"><div class="text">${escapeHtml(row.firstLine)}</div>${meta}${extra ? `<div class="actions">${extra}</div>` : ''}${confirm}</div>
<div class="buttons">${buttons}</div>
</li>`;
}

function renderSent(sent: SentRow[], t: T, ui: Ui): string {
  if (sent.length === 0) return '';
  const open = ui.sentOpen === true;
  const items = open
    ? `<ul class="sent-list">${sent
        .map(
          (s) =>
            `<li class="sent-row" data-id="${escapeHtml(s.id)}"><div class="text">${escapeHtml(s.firstLine)}</div><button class="secondary" data-action="repark" data-id="${escapeHtml(s.id)}">${escapeHtml(t('ext.repark'))}</button></li>`,
        )
        .join('')}</ul>`
    : '';
  return `<section class="sent"><button class="toggle" data-action="toggle-sent" aria-expanded="${open}">${open ? '▾' : '▸'} ${escapeHtml(t('ext.sent', { count: sent.length }))}</button>${items}</section>`;
}

/** The body HTML below the composer. Pure; all data-derived text is escaped. */
export function render(model: Model, t: T, ui: Ui = {}): string {
  const list = model.empty
    ? `<p class="empty">${escapeHtml(t('ext.empty'))}</p>`
    : `<ol class="rows">${model.rows.map((r) => renderRow(r, t, ui)).join('')}</ol>`;
  const footer = model.delivery
    ? `<footer class="delivery">${escapeHtml(t(model.delivery === 'box' ? 'ext.delivery.box' : 'ext.delivery.send'))}</footer>`
    : '';
  return `${list}${renderSent(model.sent, t, ui)}${footer}`;
}
