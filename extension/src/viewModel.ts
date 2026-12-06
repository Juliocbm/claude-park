import { isEvent, reduce, type Event, type Item } from '../../plugins/park/src/core/events.js';
import { isAlive } from '../../plugins/park/src/core/sessions.js';
import { t } from '../../plugins/park/src/core/i18n.js';

type Lang = 'en' | 'es';

/** A session record as the mod writes it (only the fields the window uses). */
export interface SessionInfo {
  id: string;
  name?: string;
  account?: string;
  state: 'busy' | 'background' | 'idle';
  beat: number;
}

export interface Row {
  n: number;
  id: string;
  text: string;
  firstLine: string;
  status: Item['status'];
  statusLabel: string;
  sessionLabel: string;
  canRun: boolean;
  canNow: boolean;
  canCancel: boolean;
  canEdit: boolean;
}

export interface SentRow {
  id: string;
  firstLine: string;
  sentAt: number;
  canRepark: true;
}

export interface Model {
  title: string;
  rows: Row[];
  sent: SentRow[];
  count: number;
  delivery: 'box' | 'send' | null;
  empty: boolean;
}

export interface ModelInput {
  items: Item[];
  sent: Item[];
  sessions: SessionInfo[];
  now: number;
  root: string;
  lang: Lang;
  delivery: 'box' | 'send' | null;
  /** Items handed to a terminal the window opened and not claimed yet: id -> when (`pendingHandoffs`). */
  handoffs?: Map<string, number>;
}

const MAX_SENT = 20;

/**
 * How long after the window hands an item to a terminal it opened (W10) its row says the session is opening: the
 * session's park plugin claims within 60 s of its start, and claude takes a few seconds to start. After that (a
 * session without the plugin never claims) the row is plainly pending again.
 */
export const HANDOFF_LABEL_MS = 90_000;

/**
 * The items the window handed to a terminal it opened (W10) that no session has claimed yet: id -> the time of that
 * `run`. No session is `handoff:<token>`, so the core derives these items pending and clears their target: this
 * reduces the raw events with every target alive.
 */
export function pendingHandoffs(events: Event[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const item of reduce(events, () => true).items) {
    const target = item.target;
    if (item.status !== 'waiting' || target === null || !target.startsWith('handoff:')) continue;
    let at = 0;
    for (const e of events) {
      if (isEvent(e) && e.type === 'run' && e.id === item.id && e.target === target && e.at > at) at = e.at;
    }
    out.set(item.id, at);
  }
  return out;
}

function firstLine(text: string): string {
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed !== '') return trimmed;
  }
  return '';
}

export function buildModel(input: ModelInput): Model {
  const { items, sent, sessions, now, lang, delivery } = input;
  const byId = new Map(sessions.map((s) => [s.id, s]));

  /** `name · state[ · account]` (and the same without the name) for a session id; closed when absent or its beat is stale. */
  const describe = (id: string, related: Item['related']): { name: string; label: string; short: string } => {
    const record = byId.get(id);
    const own = related && related.session === id ? related : null;
    const name = record?.name || own?.name || id.slice(0, 8);
    const account = record?.account ?? own?.account ?? 'default';
    const state = record && isAlive(record, now) ? record.state : 'closed';
    let short = t(lang, `ext.state.${state}`);
    if (account !== 'default') short += ` · ${account}`;
    return { name, label: `${name} · ${short}`, short };
  };

  const rows: Row[] = items.map((item, i) => {
    const waiting = item.status === 'waiting';
    const inBox = item.status === 'in-box';
    let statusLabel = '';
    let sessionLabel = '';
    if ((waiting || inBox) && item.target) {
      const d = describe(item.target, item.related);
      sessionLabel = d.short; // the status label already names the session
      statusLabel = t(lang, waiting ? 'ext.waiting' : 'ext.inBox', { session: d.name });
    } else {
      if (item.related) sessionLabel = describe(item.related.session, item.related).label;
      const handedAt = input.handoffs?.get(item.id);
      if (handedAt !== undefined && now - handedAt < HANDOFF_LABEL_MS) {
        statusLabel = t(lang, 'ext.handoffPending');
      }
    }
    return {
      n: i + 1,
      id: item.id,
      text: item.text,
      firstLine: firstLine(item.text),
      status: item.status,
      statusLabel,
      sessionLabel,
      canRun: item.status === 'pending' || waiting,
      canNow: waiting,
      canCancel: waiting || inBox,
      canEdit: true,
    };
  });

  return {
    title: t(lang, 'ext.title'),
    rows,
    sent: sent.slice(0, MAX_SENT).map((item) => ({
      id: item.id,
      firstLine: firstLine(item.text),
      sentAt: item.sentAt ?? 0,
      canRepark: true as const,
    })),
    count: rows.length,
    delivery,
    empty: rows.length === 0,
  };
}
