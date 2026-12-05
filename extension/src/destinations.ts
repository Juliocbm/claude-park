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
 * the caller's platform rule; session roots are normalized here with the same rule (`caseInsensitive`). A session
 * belongs to the folder where it started: only a root equal to the workspace's counts (one that started in a
 * subfolder reads that folder's own pile and would never see the run).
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
  const here = (s: WorkspaceSession): boolean =>
    typeof s.root === 'string' && normalizeRoot(s.root, caseInsensitive) === root;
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
    } else if (isSessionId(related.session)) {
      const account = live?.account ?? related.account ?? 'default';
      if (isAccountName(account)) {
        const name = live?.name || related.name || related.session.slice(0, 8);
        out.push({ kind: 'resume', id: related.session, account, label: t(lang, 'ext.dest.closed', { session: name }) });
      }
    }
  }
  const others = sessions
    .filter((s) => s.id !== related?.session && isAlive(s, now) && here(s))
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
 * The destinations this window can actually open. A terminal (new, or a resume) needs a native claude; without one a
 * resume falls back to the Claude Code link, which, like a new VS Code session, needs the Claude Code extension
 * (without it `openExternal` still resolves true and the item would leave the pile for no session). Open sessions
 * need neither: their own park plugin delivers.
 */
export function usableDestinations(all: Destination[], can: { terminal: boolean; vscodeLink: boolean }): Destination[] {
  return all.filter((d) => {
    switch (d.kind) {
      case 'session':
        return true;
      case 'newTerminal':
        return can.terminal;
      case 'newVscode':
        return can.vscodeLink;
      case 'resume':
        return can.terminal || can.vscodeLink;
    }
  });
}

/**
 * The query of the Claude Code extension's `/open` URI handler (it reads it with URLSearchParams). The host builds the
 * URI with `Uri.from({ ..., query })`, never `Uri.parse` (which would percent-decode `&`, `+` and `%XX` in the text).
 * With `sessionId` it adds `session=` (unverified live: best-effort fallback only).
 */
export function openQuery(text: string, sessionId?: string): string {
  const session = sessionId === undefined ? '' : `session=${encodeURIComponent(sessionId)}&`;
  return `${session}prompt=${encodeURIComponent(text)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Claude session ids are canonical UUIDs: anything else is never offered for resume nor put on a command line. */
export function isSessionId(id: unknown): id is string {
  return typeof id === 'string' && UUID.test(id);
}

/** An account is a folder name under home: no separators, not `.`/`..`. */
export function isAccountName(account: unknown): account is string {
  return typeof account === 'string' && account !== '' && account !== '.' && account !== '..' && !/[\\/]/.test(account);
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

/** A handoff token for a terminal session: 16 base-36 characters, new for every terminal the window opens. */
export function newHandoffToken(random: () => number = Math.random): string {
  let token = '';
  for (let i = 0; i < 16; i++) token += Math.floor(random() * 36).toString(36);
  return token;
}

/**
 * Where the window leaves an item for a terminal session it opened: no session has this id, so every reader sees the
 * item pending until the park plugin in the session started with `PARK_HANDOFF=<token>` writes a `run` toward itself.
 */
export function handoffTarget(token: string): string {
  return `handoff:${token}`;
}

export interface TerminalOpts {
  id?: string;
  account?: string;
  handoff: string;
  home: string;
  root: string;
  claudePath: string;
}

export interface TerminalSpec {
  name: string;
  shellPath: string;
  shellArgs: string[];
  cwd: string;
  env: Record<string, string | null>;
}

/**
 * The terminal for a new or resumed session. `root` is the real workspace folder path (the terminal's cwd). No item
 * text goes on the command line: the session starts with `PARK_HANDOFF=<token>` and its park plugin claims the items
 * waiting for `handoff:<token>`, then delivers them like any other (box or send). The default account deletes an
 * inherited CLAUDE_CONFIG_DIR (`null`), so resume never lands in another account.
 */
export function terminalSpec(kind: 'new' | 'resume', opts: TerminalOpts): TerminalSpec {
  const configDir =
    !opts.account || opts.account === 'default'
      ? null
      : `${opts.home.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')}/${opts.account}`;
  return {
    name: 'Claude Code',
    shellPath: opts.claudePath,
    shellArgs: kind === 'resume' ? ['-r', String(opts.id)] : [],
    cwd: opts.root,
    env: { CLAUDE_CONFIG_DIR: configDir, PARK_HANDOFF: opts.handoff },
  };
}
