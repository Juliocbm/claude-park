import { randomBytes } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import * as vscode from 'vscode';
import { reduce, type Event } from '../../plugins/park/src/core/events.js';
import { resolveLanguage, t } from '../../plugins/park/src/core/i18n.js';
import { isAlive } from '../../plugins/park/src/core/sessions.js';
import { createStore } from '../../plugins/park/src/core/store.js';
import { toEvent, type PageMessage } from './actions.ts';
import { createNodeFs } from './fsNode.ts';
import { renderPage } from './html.ts';
import { newWriter, placeFor } from './place.ts';
import { buildStrings } from './strings.ts';
import { buildModel, type Model, type SessionInfo } from './viewModel.ts';

type Lang = 'en' | 'es';
type Store = ReturnType<typeof createStore>;

const DEBOUNCE_MS = 200;
const POLL_MS = 2000;

/** Computed for every post: the setting may change while the view stays alive. */
function currentLang(): Lang {
  const setting = vscode.workspace.getConfiguration('park').get<string>('language', 'auto');
  return resolveLanguage(setting === 'en' || setting === 'es' ? setting : 'auto', [vscode.env.language]);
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
  private refreshing = false;
  private again = false;
  private forceAgain = false;
  private warned = false;

  constructor() {
    this.configure();
  }

  /** (Re)builds the store for the first workspace folder; no folder means no store. */
  configure(): void {
    this.closeWatchers();
    const place = placeFor(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, homedir(), process.platform);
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
    view.onDidDispose(() => {
      if (this.view === view) this.detach();
    });
    void this.start();
  }

  private detach(): void {
    this.view = null;
    this.stopTimers();
    this.closeWatchers();
  }

  private async start(): Promise<void> {
    this.stopTimers();
    await this.refresh(true);
    if (this.view === null) return;
    await this.watchFolder();
    if (this.view === null) return;
    this.poll = setInterval(() => {
      if (this.watchers.length === 0) void this.watchFolder();
      void this.refresh(false);
    }, POLL_MS);
  }

  /** Watches the data folder, creating it lazily; recursive where the platform supports it. */
  private async watchFolder(): Promise<void> {
    const dir = this.dir;
    if (dir === null || this.watchers.length > 0) return;
    try {
      await mkdir(dir, { recursive: true });
      const onChange = () => this.schedule();
      try {
        this.watchers.push(watch(dir, { recursive: true }, onChange));
      } catch {
        for (const sub of ['log', 'sessions']) {
          await mkdir(`${dir}/${sub}`, { recursive: true });
          this.watchers.push(watch(`${dir}/${sub}`, onChange));
        }
      }
      for (const w of this.watchers) w.on('error', () => this.closeWatchers()); // the poll re-attaches
    } catch {
      this.closeWatchers(); // the 2 s poll keeps the view fresh and retries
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

  /** Rereads the pile and posts it. On a read error the last good model stays and one warning is shown. */
  async refresh(force: boolean): Promise<void> {
    if (this.refreshing) {
      this.again = true;
      this.forceAgain ||= force;
      return;
    }
    this.refreshing = true;
    try {
      do {
        this.again = false;
        const forced = force || this.forceAgain;
        this.forceAgain = false;
        force = false;
        await this.refreshOnce(forced);
      } while (this.again);
    } finally {
      this.refreshing = false;
    }
  }

  private async refreshOnce(force: boolean): Promise<void> {
    const lang = currentLang();
    const now = Date.now();
    const blank = () => buildModel({ items: [], sent: [], sessions: [], now, root: '', lang, delivery: null });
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
      this.model = buildModel({ items, sent, sessions, now, root: '', lang, delivery: null });
      this.warned = false;
    } catch {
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

  /** Handles a page message. `ready` is answered with the current model; edits go to the store, then refresh. */
  async onMessage(msg: PageMessage): Promise<void> {
    if (msg?.type === 'ready') {
      await this.refresh(true);
      return;
    }
    if (msg?.type === 'run') return; // Task 6
    const store = this.store;
    if (store === null || this.model === null) return;
    const event = toEvent(msg, this.model);
    if (event === null) return;
    try {
      await store.append(event.type, event.id, event.data, Date.now());
    } catch {
      void vscode.window.showWarningMessage(t(currentLang(), 'ext.writeError'));
      return;
    }
    await this.refresh(false);
  }

  dispose(): void {
    this.detach();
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
    vscode.window.registerWebviewViewProvider('park.pile', new PileProvider(context.extensionUri, pile)),
  );
}

export function deactivate(): void {}
