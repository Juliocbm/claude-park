import * as vscode from 'vscode';
import { renderShell } from './html.ts';

class PileProvider implements vscode.WebviewViewProvider {
  resolveWebviewView(view: vscode.WebviewView): void {
    view.webview.options = { enableScripts: true };
    view.webview.html = renderShell('Park', 'park0nonce');
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('park.pile', new PileProvider()),
  );
}

export function deactivate(): void {}
