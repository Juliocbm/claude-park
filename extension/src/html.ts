import { escapeHtml } from './render.ts';

export interface PageOptions {
  title: string;
  nonce: string;
  cspSource: string;
  scriptUri: string;
  styleUri: string;
}

export function csp(cspSource: string, nonce: string): string {
  return `default-src 'none'; img-src ${cspSource}; style-src ${cspSource}; script-src 'nonce-${nonce}';`;
}

/** The static page: composer + an empty root the page script fills. Texts arrive later with the model. */
export function renderPage(o: PageOptions): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp(o.cspSource, o.nonce))}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(o.title)}</title>
<link href="${escapeHtml(o.styleUri)}" rel="stylesheet">
</head>
<body>
<div class="composer">
<textarea id="composer" rows="3"></textarea>
<button id="add"></button>
</div>
<div id="root"></div>
<script nonce="${escapeHtml(o.nonce)}" src="${escapeHtml(o.scriptUri)}"></script>
</body>
</html>`;
}
