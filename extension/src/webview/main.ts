import { render, reopenEdit } from '../render.ts';
import type { Ui } from '../render.ts';
import type { Model } from '../viewModel.ts';
import { moveTarget } from '../moveTarget.ts';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const root = document.getElementById('root') as HTMLElement;
const composer = document.getElementById('composer') as HTMLTextAreaElement;
const addButton = document.getElementById('add') as HTMLButtonElement;

let model: Model | null = null;
let strings: Record<string, string> = {};
const ui: Required<Ui> = { editing: {}, confirming: null, sentOpen: false };
let focusAfterRender: string | null = null;

/** The document is discarded when the view is hidden: keep the owner's unsent work in the webview state. */
interface Saved { draft: string; editing: Record<string, string>; sentOpen: boolean }
function persist(): void {
  const state: Saved = { draft: composer.value, editing: ui.editing, sentOpen: ui.sentOpen };
  vscode.setState(state);
}
const saved = vscode.getState() as Partial<Saved> | undefined;
if (saved) {
  composer.value = typeof saved.draft === 'string' ? saved.draft : '';
  ui.editing = saved.editing && typeof saved.editing === 'object' ? { ...saved.editing } : {};
  ui.sentOpen = saved.sentOpen === true;
}

/** Look up a text the host sent and fill its {param} placeholders. */
function t(key: string, params: Record<string, string | number> = {}): string {
  const template = strings[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

function draw(): void {
  if (!model) return;
  // Drop edit/confirm state of items that no longer exist.
  const ids = new Set(model.rows.map((r) => r.id));
  for (const id of Object.keys(ui.editing)) if (!ids.has(id)) delete ui.editing[id];
  if (ui.confirming && !ids.has(ui.confirming)) ui.confirming = null;

  // Keep the focus and caret of an open inline edit across the redraw.
  const active = document.activeElement;
  const editing = active instanceof HTMLTextAreaElement && root.contains(active) && active.classList.contains('edit');
  const editId = editing ? (active.dataset.id ?? null) : null;
  const caret: [number, number] | null = editing ? [active.selectionStart, active.selectionEnd] : null;

  dragId = null; // a redraw replaces the rows: a stale drag id must not post a move
  root.innerHTML = render(model, t, ui);
  persist();

  const target = focusAfterRender;
  focusAfterRender = null;
  if (target) {
    root.querySelector<HTMLElement>(`li.row[data-id="${CSS.escape(target)}"]`)?.focus();
  } else if (editId) {
    const ta = root.querySelector<HTMLTextAreaElement>(`textarea.edit[data-id="${CSS.escape(editId)}"]`);
    if (ta) {
      ta.focus();
      if (caret) ta.setSelectionRange(caret[0], caret[1]);
    }
  }
}

function applyStrings(): void {
  composer.placeholder = t('ext.placeholder');
  addButton.textContent = t('ext.add');
}

// The composer lives outside `root`, so a redraw never touches what the owner is typing.
function addFromComposer(): void {
  const text = composer.value;
  if (text.trim() === '') return;
  vscode.postMessage({ type: 'add', text });
  composer.value = '';
  persist();
}

composer.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    addFromComposer();
  }
});
composer.addEventListener('input', persist);
addButton.addEventListener('click', addFromComposer);

root.addEventListener('input', (e) => {
  const el = e.target;
  if (el instanceof HTMLTextAreaElement && el.classList.contains('edit') && el.dataset.id) {
    ui.editing[el.dataset.id] = el.value;
  }
});

root.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el || !model) return;
  const id = el.dataset.id ?? '';
  switch (el.dataset.action) {
    case 'run': vscode.postMessage({ type: 'run', id }); break;
    case 'now': vscode.postMessage({ type: 'now', id }); break;
    case 'cancel': vscode.postMessage({ type: 'cancel', id }); break;
    case 'repark': vscode.postMessage({ type: 'repark', id }); break;
    case 'edit': {
      const row = model.rows.find((r) => r.id === id);
      if (row) {
        ui.editing[id] = row.text;
        ui.confirming = null;
        draw();
        root.querySelector<HTMLTextAreaElement>(`textarea.edit[data-id="${CSS.escape(id)}"]`)?.focus();
      }
      break;
    }
    case 'save': {
      const text = ui.editing[id];
      delete ui.editing[id];
      if (text !== undefined) vscode.postMessage({ type: 'edit', id, text });
      draw();
      break;
    }
    case 'discard': delete ui.editing[id]; draw(); break;
    case 'remove': ui.confirming = id; draw(); break;
    case 'confirm-remove':
      ui.confirming = null;
      vscode.postMessage({ type: 'remove', id });
      draw();
      break;
    case 'cancel-remove': ui.confirming = null; draw(); break;
    case 'toggle-sent': ui.sentOpen = !ui.sentOpen; draw(); break;
  }
});

/** Keyboard reorder: Alt+Up / Alt+Down on a focused row. `before` is the id it goes before, or null for the end. */
root.addEventListener('keydown', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('li.row');
  if (!row || e.target !== row || !e.altKey || !model) return;
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  const id = row.dataset.id ?? '';
  e.preventDefault();
  const move = moveTarget(model.rows.map((r) => r.id), id, { dir: e.key === 'ArrowUp' ? 'up' : 'down' });
  if (!move) return;
  focusAfterRender = id;
  vscode.postMessage({ type: 'move', id, before: move.before });
});

/** HTML5 drag and drop reorder. Only the row itself starts a drag, with a Park-specific MIME type. */
const DRAG_TYPE = 'application/x-park-item';
let dragId: string | null = null;
root.addEventListener('dragstart', (e) => {
  const row = e.target;
  if (!(row instanceof HTMLElement) || !row.matches('li.row') || !row.dataset.id) return;
  dragId = row.dataset.id;
  e.dataTransfer?.setData(DRAG_TYPE, dragId);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  row.classList.add('dragging');
});
function clearDropMarks(): void {
  root.querySelectorAll('.dragging, .drop-before, .drop-after').forEach((el) => el.classList.remove('dragging', 'drop-before', 'drop-after'));
}
root.addEventListener('dragend', () => {
  dragId = null;
  clearDropMarks();
});
function isParkDrag(e: DragEvent): boolean {
  return dragId !== null && !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(DRAG_TYPE);
}
function dropPosition(e: DragEvent): { row: HTMLElement; after: boolean } | null {
  const row = (e.target as HTMLElement).closest<HTMLElement>('li.row');
  if (!row) return null;
  const rect = row.getBoundingClientRect();
  return { row, after: e.clientY > rect.top + rect.height / 2 };
}
root.addEventListener('dragover', (e) => {
  if (!isParkDrag(e)) return;
  e.preventDefault();
  root.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  const pos = dropPosition(e);
  if (pos) pos.row.classList.add(pos.after ? 'drop-after' : 'drop-before');
});
root.addEventListener('drop', (e) => {
  if (!isParkDrag(e) || !model) return;
  e.preventDefault();
  const pos = dropPosition(e);
  const id = dragId as string;
  dragId = null;
  clearDropMarks();
  if (!pos) return;
  const ids = model.rows.map((r) => r.id);
  const targetIndex = ids.indexOf(pos.row.dataset.id ?? '');
  if (targetIndex < 0) return;
  const move = moveTarget(ids, id, { index: pos.after ? targetIndex + 1 : targetIndex });
  if (move) vscode.postMessage({ type: 'move', id, before: move.before });
});

window.addEventListener('message', (e: MessageEvent) => {
  const msg = e.data as { type?: string; model?: Model; strings?: Record<string, string>; text?: string; id?: string };
  if (msg?.type === 'restoreDraft' && typeof msg.text === 'string') {
    // The host could not save an add: give the text back, ahead of anything typed since.
    composer.value = composer.value === '' ? msg.text : `${msg.text}
${composer.value}`;
    persist();
    return;
  }
  if (msg?.type === 'restoreEdit' && typeof msg.id === 'string' && typeof msg.text === 'string') {
    // The host could not save an edit: reopen it with the owner's text (drawn if the item is still there).
    reopenEdit(ui, msg.id, msg.text);
    persist();
    draw();
    return;
  }
  if (msg?.type === 'focusInput') {
    composer.focus();
    return;
  }
  if (msg?.type !== 'model' || !msg.model) return;
  model = msg.model;
  if (msg.strings) strings = msg.strings;
  applyStrings();
  draw();
});

vscode.postMessage({ type: 'ready' });
