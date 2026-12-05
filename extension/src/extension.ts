import { randomBytes } from 'node:crypto';
import { statSync, watch, type FSWatcher } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import * as vscode from 'vscode';
import { reduce, type Event, type Item } from '../../plugins/park/src/core/events.js';
import { t } from '../../plugins/park/src/core/i18n.js';
import { isAlive } from '../../plugins/park/src/core/sessions.js';
import { createStore } from '../../plugins/park/src/core/store.js';
import { restoreFor, toEvent, type PageMessage } from './actions.ts';
import { coalesce } from './coalesce.ts';
import {
  destinationsFor,
  findClaudeExecutable,
  handoffTarget,
  newHandoffToken,
  terminalSpec,
  openQuery,
  usableDestinations,
  type Destination,
  type WorkspaceSession,
} from './destinations.ts';
import { createNodeFs } from './fsNode.ts';
import { renderPage } from './html.ts';
import { newWriter, placeFor, type Place } from './place.ts';
import { deliveryFrom, languageFrom } from './settings.ts';
import { buildStrings } from './strings.ts';
import { buildModel, pendingHandoffs, type Model, type SessionInfo } from './viewModel.ts';

type Lang = 'en' | 'es';
type Store = ReturnType<typeof createStore>;

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

const DEBOUNCE_MS = 200;
const POLL_MS = 2000;
/** The Claude Code extension: its id is also the authority of its `/open` link. */
const CLAUDE_CODE = 'anthropic.claude-code';

/** Computed for every post: the setting may change while the view stays alive. */
function currentLang(): Lang {
  return languageFrom(vscode.workspace.getConfiguration('park').get<string>('language', 'auto'), vscode.env.language);
}

/** The active delivery from Claude Code's settings file, best effort: no file or unreadable means null. */
async function readDelivery(): Promise<'box' | 'send' | null> {
  try {
    return deliveryFrom(await readFile(join(homedir(), '.claude', 'settings.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The window's side of the pile: one writer per activation, a store per workspace folder, a watcher on the
 * workspace's data folder, and the model posted to the (single) view.
 */
class Pile implements vscode.Disposable {
  private readonly fs = createNodeFs();
  private readonly writer = newWriter();
  private store: Store | null = null;
  private dir: string | null = null;
  private model: Model | null = null;
  private lastPost = '';
  private view: vscode.WebviewView | null = null;
  private watchers: FSWatcher[] = [];
  private debounce: NodeJS.Timeout | undefined;
  private poll: NodeJS.Timeout | undefined;
  private warned = false;
  private gen = 0;
  private key = '';
  private place: Place | null = null;
  private items: Item[] = [];
  private sessions: WorkspaceSession[] = [];
  private warnedNoClaude = false;
  private focusPending = false;
  private focusExpiry: NodeJS.Timeout | undefined;
  private pageReady = false;
  /** The delivery option last read from Claude Code's settings (null: unknown). */
  private delivery: 'box' | 'send' | null = null;
  private readonly log = vscode.window.createOutputChannel('Park');

  constructor() {
    this.configure();
  }

  /** (Re)builds the store for the first workspace folder; no folder means no store. */
  configure(): void {
    const place = placeFor(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, homedir(), process.platform);
    const key = place === null ? '' : `${place.base}|${place.slug}`;
    if (this.store !== null && key === this.key) return; // same data folder: keep the store and its writer state
    this.gen++;
    this.closeWatchers();
    this.key = key;
    this.place = place;
    this.items = [];
    this.sessions = [];
    if (place === null) {
      this.store = null;
      this.dir = null;
    } else {
      this.store = createStore({ fs: this.fs, base: place.base, slug: place.slug, writer: this.writer, root: place.root });
      this.dir = `${place.base}/ws/${place.slug}`;
    }
    this.model = null;
    this.lastPost = '';
    if (this.view) void this.start();
  }

  attach(view: vscode.WebviewView): void {
    this.detach();
    this.view = view;
    this.pageReady = false;
    view.onDidDispose(() => {
      if (this.view === view) this.detach();
    });
    // Hidden: no poll and no settings read; the watcher stays (it keeps the badge current). Shown: one refresh, then
    // the poll again.
    view.onDidChangeVisibility(() => {
      if (this.view !== view) return;
      if (view.visible) {
        void this.start();
      } else {
        clearInterval(this.poll);
        this.poll = undefined;
      }
    });
    void this.start();
  }

  private detach(): void {
    this.gen++;
    this.view = null;
    this.stopTimers();
    this.closeWatchers();
  }

  private async start(): Promise<void> {
    const gen = ++this.gen;
    this.stopTimers();
    await this.refresh(true);
    if (gen !== this.gen) return;
    await this.watchFolder(gen);
    if (gen !== this.gen || this.view?.visible !== true) return; // hidden: becoming visible starts again
    clearInterval(this.poll);
    this.poll = setInterval(() => {
      if (gen !== this.gen) return;
      if (this.watchers.length === 0) void this.watchFolder(gen);
      void this.refresh(false);
    }, POLL_MS);
  }

  /** Watches the data folder only if it exists (the store's own writes create it); the poll retries. */
  private async watchFolder(gen: number): Promise<void> {
    const dir = this.dir;
    if (dir === null || this.watchers.length > 0) return;
    try {
      await stat(dir);
      if (gen !== this.gen || this.watchers.length > 0) return;
      const onChange = () => this.schedule();
      const added: FSWatcher[] = [];
      try {
        added.push(watch(dir, { recursive: true }, onChange));
      } catch {
        for (const sub of ['log', 'sessions']) {
          try {
            added.push(watch(`${dir}/${sub}`, onChange));
          } catch {
            // missing for now: the poll covers it
          }
        }
      }
      for (const w of added) w.on('error', () => this.closeWatchers()); // the poll re-attaches
      this.watchers = added;
    } catch {
      // folder not there yet
    }
  }

  private schedule(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.refresh(false), DEBOUNCE_MS);
  }

  private stopTimers(): void {
    clearTimeout(this.debounce);
    clearInterval(this.poll);
    this.debounce = undefined;
    this.poll = undefined;
  }

  private closeWatchers(): void {
    for (const w of this.watchers) {
      try {
        w.close();
      } catch {
        // already closed
      }
    }
    this.watchers = [];
  }

  /**
   * Rereads the pile and posts it. On a read error the last good model stays and one warning is shown. One read at a
   * time; a call made while one runs resolves after the next read, so its caller sees the pile as of its call.
   */
  private readonly refreshQueue = coalesce((force) => this.refreshOnce(force));
  refresh(force: boolean): Promise<void> {
    return this.refreshQueue(force);
  }

  private async refreshOnce(force: boolean): Promise<void> {
    const lang = currentLang();
    const now = Date.now();
    // Claude Code's settings file is read only while the view shows its footer; hidden, the last value stays.
    if (this.view?.visible === true) this.delivery = await readDelivery();
    const delivery = this.delivery;
    const blank = () => buildModel({ items: [], sent: [], sessions: [], now, root: '', lang, delivery });
    if (this.store === null) {
      this.model = blank();
      this.post(lang, force, t(lang, 'ext.noFolder'));
      return;
    }
    try {
      const events = (await this.store.load()) as Event[];
      const sessions = (await this.store.loadSessions(now)) as SessionInfo[];
      const byId = new Map(sessions.map((s) => [s.id, s]));
      const { items, sent } = reduce(events, (id: string) => {
        const record = byId.get(id);
        return record !== undefined && isAlive(record, now);
      });
      this.items = items;
      this.sessions = sessions as WorkspaceSession[];
      this.model = buildModel({ items, sent, sessions, now, root: '', lang, delivery, handoffs: pendingHandoffs(events) });
      this.warned = false;
    } catch (err) {
      this.log.appendLine(`read error: ${String(err)}`);
      if (!this.warned) {
        this.warned = true;
        void vscode.window.showWarningMessage(t(lang, 'ext.readError'));
      }
      this.model ??= blank();
    }
    this.post(lang, force);
  }

  /** Posts the model (always with strings) and updates the badge; identical posts are skipped unless forced. */
  private post(lang: Lang, force: boolean, emptyText?: string): void {
    const view = this.view;
    const model = this.model;
    if (view === null || model === null) return;
    const strings = buildStrings(lang);
    if (emptyText !== undefined) strings['ext.empty'] = emptyText;
    const count = model.count;
    view.badge = count > 0 ? { value: count, tooltip: t(lang, 'ext.badge', { count: String(count) }) } : undefined;
    const body = JSON.stringify({ model, strings });
    if (!force && body === this.lastPost) return;
    this.lastPost = body;
    void view.webview.postMessage({ type: 'model', model, strings });
  }

  /** Hands an unsaved add back to the page so the owner does not lose it. */
  private restoreDraft(text: string): void {
    void this.view?.webview.postMessage({ type: 'restoreDraft', text });
  }

  /** Asks the page to put the cursor in the composer, once (now if the page is up, else after its next `ready`). */
  requestComposerFocus(): void {
    this.focusPending = true;
    clearTimeout(this.focusExpiry);
    // A hidden view drops posts and reloads its page when shown: keep the request for that `ready`, briefly.
    this.focusExpiry = setTimeout(() => (this.focusPending = false), 3000);
    if (this.view !== null && this.pageReady) void this.view.webview.postMessage({ type: 'focusInput' });
  }

  private sendFocus(): void {
    this.focusPending = false;
    clearTimeout(this.focusExpiry);
    void this.view?.webview.postMessage({ type: 'focusInput' });
  }

  /** Handles a page message. `ready` is answered with the current model; edits go to the store, then refresh. */
  async onMessage(msg: PageMessage): Promise<void> {
    if (msg?.type === 'ready') {
      this.pageReady = true;
      await this.refresh(true);
      if (this.focusPending) this.sendFocus();
      return;
    }
    if (msg?.type === 'run') {
      await this.runItem(msg.id);
      return;
    }
    const lang = currentLang();
    const store = this.store;
    if (store === null) {
      if (msg?.type === 'add' && typeof msg.text === 'string' && msg.text.trim() !== '') {
        this.restoreDraft(msg.text);
        void vscode.window.showWarningMessage(t(lang, 'ext.noFolder'));
      }
      return;
    }
    if (this.model === null && msg?.type !== 'add') await this.refresh(false);
    if (this.model === null && msg?.type !== 'add') return;
    // An add needs no model: it is valid on its own and must not be dropped while a refresh is running.
    const event = toEvent(msg, this.model ?? buildModel({ items: [], sent: [], sessions: [], now: Date.now(), root: '', lang, delivery: null }));
    if (event === null) return;
    try {
      await store.append(event.type, event.id, event.data, Date.now());
    } catch (err) {
      this.log.appendLine(`write error: ${String(err)}`);
      void vscode.window.showWarningMessage(t(lang, 'ext.writeError'));
      const back = restoreFor(event); // an unsaved add or edit goes back to the page
      if (back !== null) void this.view?.webview.postMessage(back);
      return;
    }
    await this.refresh(false);
  }

  /** The native claude executable on PATH (never a .cmd/.bat/.ps1 shim), or null. */
  private claudePath(): string | null {
    const env = process.env;
    const pathEnv = env.PATH ?? env.Path ?? env.path ?? '';
    return findClaudeExecutable(pathEnv, process.platform, (p) => isAbsolute(p) && isFile(p));
  }

  /** ▶: pick a destination, then deliver (session: a `run` event) or open a new/closed session and record the exit. */
  private async runItem(id: unknown): Promise<void> {
    const lang = currentLang();
    const store = this.store;
    const place = this.place;
    if (store === null || place === null || typeof id !== 'string') return;
    await this.refresh(false); // pick from fresh sessions and the item's current text
    const item = this.items.find((i) => i.id === id);
    if (!item || (item.status !== 'pending' && item.status !== 'waiting')) return;
    const claudePath = this.claudePath();
    const all = destinationsFor(item, this.sessions, Date.now(), place.root, lang, process.platform === 'win32');
    const dests = usableDestinations(all, {
      terminal: claudePath !== null,
      vscodeLink: vscode.extensions.getExtension(CLAUDE_CODE) !== undefined,
    });
    const picks = dests.map((d) => ({
      label: d.label,
      detail: d.kind === 'session' ? d.detail : undefined,
      dest: d,
    }));
    const pick = await vscode.window.showQuickPick(picks, { placeHolder: t(lang, 'ext.run') });
    if (!pick) return; // cancelled: nothing is written
    const d: Destination = pick.dest;
    // The pile may have changed while the QuickPick was open: re-check the item and use its CURRENT text.
    await this.refresh(false);
    const current = this.items.find((i) => i.id === id);
    if (!current || (current.status !== 'pending' && current.status !== 'waiting')) {
      void vscode.window.showWarningMessage(t(lang, 'ext.writeError'));
      return;
    }
    const text = current.text;
    if (d.kind === 'session') {
      await this.write(lang, async () => {
        await store.append('run', id, { target: d.id }, Date.now());
      });
      await this.refresh(false);
      return;
    }
    let target: string;
    // The VS Code link carries the text (it leaves the pile as `sent`); a terminal gets no text (W10): its session's
    // park plugin claims the handoff target and delivers the item like any other.
    let carried: boolean;
    try {
      if (d.kind === 'newVscode') {
        target = 'new-vscode';
        carried = true;
        await this.openLink(openQuery(text));
      } else if (claudePath !== null) {
        const handoff = newHandoffToken();
        target = handoffTarget(handoff);
        carried = false;
        const spec = terminalSpec(d.kind === 'resume' ? 'resume' : 'new', {
          id: d.kind === 'resume' ? d.id : undefined,
          account: d.kind === 'resume' ? d.account : undefined,
          handoff,
          home: homedir(),
          root: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? place.root, // the real path, not the normalized one
          claudePath,
        });
        vscode.window.createTerminal(spec).show();
      } else if (d.kind === 'resume') {
        // Best effort, unverified live: the Claude Code link with session=<id>&prompt=...
        target = d.id;
        carried = true;
        await this.openLink(openQuery(text, d.id));
        if (!this.warnedNoClaude) {
          this.warnedNoClaude = true;
          void vscode.window.showWarningMessage(t(lang, 'ext.noNativeClaude'));
        }
      } else {
        return;
      }
    } catch (err) {
      this.log.appendLine(`open error: ${String(err)}`);
      void vscode.window.showWarningMessage(t(lang, 'ext.openError'));
      return; // nothing written: the item stays in the pile
    }
    // `sent` only applies from waiting/in-box, so the item first goes to `waiting` on the target. One timestamp for
    // the pair. Without the plugin in the terminal session nobody claims the handoff target, so the item shows
    // pending again: nothing is lost.
    const at = Date.now();
    const written = await this.write(lang, async () => {
      await store.append('run', id, { target }, at);
      if (carried) await store.append('sent', id, { session: target, text }, at);
    });
    // The terminal opens empty and the item only moves once its session starts: say where it is going (E4).
    if (written && !carried) void vscode.window.showInformationMessage(t(lang, 'ext.handoffStarted'));
    await this.refresh(false);
  }

  /** Runs a store write; on failure logs it, warns once per failure and returns false. */
  private async write(lang: Lang, fn: () => Promise<void>): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (err) {
      this.log.appendLine(`write error: ${String(err)}`);
      void vscode.window.showWarningMessage(t(lang, 'ext.writeError'));
      return false;
    }
  }

  /** The Claude Code `/open` link. Built with Uri.from: Uri.parse would percent-decode the encoded query. */
  private async openLink(query: string): Promise<void> {
    const uri = vscode.Uri.from({ scheme: vscode.env.uriScheme, authority: CLAUDE_CODE, path: '/open', query });
    const ok = await vscode.env.openExternal(uri);
    if (!ok) throw new Error('openExternal declined');
  }

  dispose(): void {
    clearTimeout(this.focusExpiry);
    this.detach();
    this.log.dispose();
  }
}

class PileProvider implements vscode.WebviewViewProvider {
  private readonly extensionUri: vscode.Uri;
  private readonly pile: Pile;
  constructor(extensionUri: vscode.Uri, pile: Pile) {
    this.extensionUri = extensionUri;
    this.pile = pile;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    const { webview } = view;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'media'),
        vscode.Uri.joinPath(this.extensionUri, 'dist'),
      ],
    };
    // A fresh nonce on every resolve. The view may stay alive while its document is recreated (then this does not
    // run again): the page posting `ready` on every load is what re-syncs it.
    const nonce = randomBytes(16).toString('base64url');
    webview.html = renderPage({
      title: 'Park',
      nonce,
      cspSource: webview.cspSource,
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'view.css')).toString(),
    });
    webview.onDidReceiveMessage((msg: PageMessage) => void this.pile.onMessage(msg));
    this.pile.attach(view);
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const pile = new Pile();
  context.subscriptions.push(
    pile,
    vscode.workspace.onDidChangeWorkspaceFolders(() => pile.configure()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('park.language')) void pile.refresh(true);
    }),
    vscode.commands.registerCommand('park.add', async () => {
      pile.requestComposerFocus();
      await vscode.commands.executeCommand('park.pile.focus');
    }),
    vscode.commands.registerCommand('park.focus', () => vscode.commands.executeCommand('park.pile.focus')),
    vscode.window.registerWebviewViewProvider('park.pile', new PileProvider(context.extensionUri, pile)),
  );
}

export function deactivate(): void {}
