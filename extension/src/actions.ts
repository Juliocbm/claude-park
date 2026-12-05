import type { Model } from './viewModel.ts';

/** A message from the page that changes data (`ready` and `run` are handled elsewhere). */
export type PageMessage = { type?: string; id?: unknown; text?: unknown; before?: unknown };

export interface CoreEvent {
  type: 'add' | 'edit' | 'remove' | 'move' | 'now' | 'cancel' | 'back';
  id: string | null;
  data: Record<string, unknown>;
}

/** What the host posts back to the page so the owner's text is not lost. */
export type GiveBack = { type: 'restoreDraft'; text: string } | { type: 'restoreEdit'; id: string; text: string };

/** When writing `event` failed: an add's text goes back to the composer, an edit's to its reopened inline edit. */
export function restoreFor(event: CoreEvent): GiveBack | null {
  if (event.type === 'add') return { type: 'restoreDraft', text: String(event.data.text) };
  if (event.type === 'edit' && event.id !== null) return { type: 'restoreEdit', id: event.id, text: String(event.data.text) };
  return null;
}

/**
 * Translates a page message into a core event, or null when it is invalid (empty text, an id that is not in the
 * model, an unknown type). Pure: the host does the store calls. `run` is not a direct event (Task 6).
 */
export function toEvent(message: PageMessage, model: Model): CoreEvent | null {
  if (message === null || typeof message !== 'object') return null;
  const known = (id: unknown): id is string =>
    typeof id === 'string' && (model.rows.some((r) => r.id === id) || model.sent.some((s) => s.id === id));
  switch (message.type) {
    case 'add':
      if (typeof message.text !== 'string' || message.text.trim() === '') return null;
      return { type: 'add', id: null, data: { text: message.text } };
    case 'edit':
      if (!known(message.id) || typeof message.text !== 'string' || message.text.trim() === '') return null;
      return { type: 'edit', id: message.id, data: { text: message.text } };
    case 'remove':
    case 'now':
    case 'cancel':
      return known(message.id) ? { type: message.type, id: message.id, data: {} } : null;
    case 'repark':
      return known(message.id) ? { type: 'back', id: message.id, data: {} } : null;
    case 'move': {
      if (!known(message.id)) return null;
      const { before } = message;
      if (before === message.id) return null;
      if (before !== null && !(typeof before === 'string' && model.rows.some((r) => r.id === before))) return null;
      return { type: 'move', id: message.id, data: { before } };
    }
    default:
      return null;
  }
}
