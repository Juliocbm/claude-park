import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { renderPage } from './html.ts';
import { buildStrings } from './strings.ts';
import { buildModel } from './viewModel.ts';

type Lang = 'en' | 'es';

function currentLang(): Lang {
  const setting = vscode.workspace.getConfiguration('park').get<string>('language', 'auto');
  if (setting === 'en' || setting === 'es') return setting;
  return vscode.env.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

class PileProvider implements vscode.WebviewViewProvider {
  private readonly extensionUri: vscode.Uri;
  constructor(extensionUri: vscode.Uri) {
    this.extensionUri = extensionUri;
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
    const lang = currentLang();
    webview.html = renderPage({
      title: 'Park',
      nonce,
      cspSource: webview.cspSource,
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'view.css')).toString(),
    });
    webview.onDidReceiveMessage((msg: { type?: string }) => {
      // Task 5 turns these messages into data events. For now only `ready` is answered, with an empty model.
      if (msg?.type !== 'ready') return;
      const model = buildModel({ items: [], sent: [], sessions: [], now: Date.now(), root: '', lang, delivery: null });
      void webview.postMessage({ type: 'model', model, strings: buildStrings(lang) });
    });
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('park.pile', new PileProvider(context.extensionUri)),
  );
}

export function deactivate(): void {}
