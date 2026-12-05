import type { Item } from '../../plugins/park/src/core/events.js';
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
}

const MAX_SENT = 20;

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

  /** `name · state[ · account]` for a session id; closed when absent or its beat is stale. */
  const describe = (id: string, related: Item['related']): { name: string; label: string } => {
    const record = byId.get(id);
    const own = related && related.session === id ? related : null;
    const name = record?.name || own?.name || id.slice(0, 8);
    const account = record?.account ?? own?.account ?? 'default';
    const state = record && isAlive(record, now) ? record.state : 'closed';
    let label = `${name} · ${t(lang, `ext.state.${state}`)}`;
    if (account !== 'default') label += ` · ${account}`;
    return { name, label };
  };

  const rows: Row[] = items.map((item, i) => {
    const waiting = item.status === 'waiting';
    const inBox = item.status === 'in-box';
    let statusLabel = '';
    let sessionLabel = '';
    if ((waiting || inBox) && item.target) {
      const d = describe(item.target, item.related);
      sessionLabel = d.label;
      statusLabel = t(lang, waiting ? 'ext.waiting' : 'ext.inBox', { session: d.name });
    } else if (item.related) {
      sessionLabel = describe(item.related.session, item.related).label;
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
