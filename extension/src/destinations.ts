import type { Item } from '../../plugins/park/src/core/events.js';
import { t } from '../../plugins/park/src/core/i18n.js';
import { isAlive } from '../../plugins/park/src/core/sessions.js';
import { normalizeRoot } from '../../plugins/park/src/core/workspace.js';
import type { SessionInfo } from './viewModel.ts';

type Lang = 'en' | 'es';

export type Destination =
  | { kind: 'session'; id: string; label: string; detail: string }
  | { kind: 'resume'; id: string; account: string; label: string }
  | { kind: 'newVscode'; label: string }
  | { kind: 'newTerminal'; label: string };

/** A session record with the workspace root the mod wrote (optional: older records may lack it). */
export type WorkspaceSession = SessionInfo & { root?: string };

function detailOf(lang: Lang, state: string, account: string): string {
  const st = t(lang, `ext.state.${state}`);
  return account === 'default' ? st : `${st} · ${account}`;
}

/**
 * Where an item can run, in this order: the related session (open or closed), the other open sessions of the
 * workspace (most recent beat first), a new VS Code session, a new terminal session. `root` is already normalized by
 * the caller's platform rule; session roots are normalized here with the same rule (`caseInsensitive`).
 * A closed related session comes from the item's own `related` field (the store skips stale records).
 */
export function destinationsFor(
  item: Pick<Item, 'related'>,
  sessions: WorkspaceSession[],
  now: number,
  root: string,
  lang: Lang,
  caseInsensitive = false,
): Destination[] {
  const inside = (s: WorkspaceSession): boolean => {
    if (typeof s.root !== 'string') return false;
    const r = normalizeRoot(s.root, caseInsensitive);
    return r === root || r.startsWith(root + '/');
  };
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const out: Destination[] = [];
  const related = item.related ?? null;
  if (related) {
    const live = byId.get(related.session);
    if (live && isAlive(live, now)) {
      out.push({
        kind: 'session',
        id: live.id,
        label: t(lang, 'ext.dest.related', { session: live.name || related.name || live.id.slice(0, 8) }),
        detail: detailOf(lang, live.state, live.account ?? 'default'),
      });
    } else {
      const name = live?.name || related.name || related.session.slice(0, 8);
      out.push({
        kind: 'resume',
        id: related.session,
        account: live?.account ?? related.account ?? 'default',
        label: t(lang, 'ext.dest.closed', { session: name }),
      });
    }
  }
  const others = sessions
    .filter((s) => s.id !== related?.session && isAlive(s, now) && inside(s))
    .sort((a, b) => b.beat - a.beat);
  for (const s of others) {
    out.push({
      kind: 'session',
      id: s.id,
      label: t(lang, 'ext.dest.open', { session: s.name || s.id.slice(0, 8) }),
      detail: detailOf(lang, s.state, s.account ?? 'default'),
    });
  }
  out.push({ kind: 'newVscode', label: t(lang, 'ext.dest.newVscode') });
  out.push({ kind: 'newTerminal', label: t(lang, 'ext.dest.newTerminal') });
  return out;
}

/**
 * The Claude Code extension's URI handler: opens a new session with the text in its box. With `sessionId` it adds
 * `session=` to resume one (unverified live: best-effort fallback only).
 */
export function vscodeOpenUri(scheme: string, text: string, sessionId?: string): string {
  const session = sessionId === undefined ? '' : `session=${encodeURIComponent(sessionId)}&`;
  return `${scheme}://anthropic.claude-code/open?${session}prompt=${encodeURIComponent(text)}`;
}

/** First NATIVE claude executable on PATH (`claude.exe` on Windows, `claude` elsewhere); never .cmd/.bat/.ps1. */
export function findClaudeExecutable(
  pathEnv: string,
  platform: string,
  exists: (p: string) => boolean,
): string | null {
  const win = platform === 'win32';
  const exe = win ? 'claude.exe' : 'claude';
  for (const dir of pathEnv.split(win ? ';' : ':')) {
    const d = dir.trim().replace(/^"(.*)"$/, '$1');
    if (d === '') continue;
    const candidate = `${d.replace(/[\\/]+$/, '')}${win ? '\\' : '/'}${exe}`;
    if (exists(candidate)) return candidate;
  }
  return null;
}

export interface TerminalOpts {
  id?: string;
  account?: string;
  home: string;
  root: string;
  claudePath: string;
}

export interface TerminalSpec {
  name: string;
  shellPath: string;
  shellArgs: string[];
  cwd: string;
  env?: Record<string, string>;
}

/** The terminal for a new or resumed session. The text is one `shellArgs` element: no shell ever sees it. */
export function terminalSpec(kind: 'new' | 'resume', text: string, opts: TerminalOpts): TerminalSpec {
  const spec: TerminalSpec = {
    name: 'Claude Code',
    shellPath: opts.claudePath,
    shellArgs: kind === 'resume' ? ['-r', String(opts.id), text] : [text],
    cwd: opts.root,
  };
  if (opts.account && opts.account !== 'default') {
    spec.env = { CLAUDE_CONFIG_DIR: `${opts.home.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')}/${opts.account}` };
  }
  return spec;
}
