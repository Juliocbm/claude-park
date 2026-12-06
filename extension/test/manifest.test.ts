import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workspaceSlug, normalizeRoot } from '../../plugins/park/src/core/workspace.js';
import { renderPage, csp } from '../src/html.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const pkg = read('package.json');

test('manifest contributes', () => {
  const c = pkg.contributes;
  assert.equal(pkg.name, 'park');
  assert.equal(pkg.license, 'MIT');
  assert.deepEqual(pkg.activationEvents, []);
  assert.equal(pkg.engines.vscode, '^1.74.0');
  assert.deepEqual(c.viewsContainers.activitybar, [
    { id: 'park', title: '%container.title%', icon: 'media/park.svg' },
  ]);
  assert.deepEqual(c.views.park, [{ type: 'webview', id: 'park.pile', name: '%view.name%' }]);
  assert.deepEqual(c.commands.map((x: { command: string }) => x.command), ['park.add', 'park.focus']);
  assert.deepEqual(c.keybindings, [{ command: 'park.add', key: 'ctrl+alt+p', mac: 'cmd+alt+p' }]);
  assert.deepEqual(c.configuration.properties['park.language'].enum, ['auto', 'en', 'es']);
  assert.equal(c.configuration.properties['park.language'].default, 'auto');
});

test('the extension icon is a square PNG of at least 128x128', () => {
  assert.equal(pkg.icon, 'media/icon.png');
  const png = readFileSync(new URL(`../${pkg.icon}`, import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const width = png.readUInt32BE(16);
  assert.equal(png.readUInt32BE(20), width);
  assert.ok(width >= 128, `the icon is ${width}px wide`);
});

test('the store README links its images by absolute https URL, none of them SVG', () => {
  // vsce resolves a relative image against the repository's extension/ folder, where the images don't live: on the
  // Marketplace and Open VSX it would show up broken. Both stores refuse SVG images in the README.
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const images = [
    ...[...readme.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]),
    ...[...readme.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
  ];
  assert.ok(images.length > 0);
  for (const src of images) {
    assert.match(src, /^https:\/\//, src);
    assert.doesNotMatch(src, /\.svg(\?|$)/i, src);
  }
});

test('every %key% exists in both nls files', () => {
  const keys = [...JSON.stringify(pkg).matchAll(/"%([^%"]+)%"/g)].map((m) => m[1]);
  assert.ok(keys.length > 0);
  for (const file of ['package.nls.json', 'package.nls.es.json']) {
    const nls = read(file);
    for (const k of keys) assert.ok(k in nls, `${k} missing in ${file}`);
  }
});

test('W1: the ESM core is importable from a TS test', () => {
  const slug = workspaceSlug(normalizeRoot('C:\Proj\App', true));
  assert.equal(typeof slug, 'string');
  assert.ok(slug.length > 0);
});

test('W1: an extension TS module is importable and escapes text', () => {
  const html = renderPage({ title: '<b>"x"</b>', nonce: 'n1', cspSource: 'vsc-src', scriptUri: 's.js', styleUri: 'v.css' });
  assert.ok(html.includes('nonce-n1'));
  assert.ok(!html.includes('<b>'));
  assert.equal(csp('vsc-src', 'n1'), "default-src 'none'; img-src vsc-src; style-src vsc-src; script-src 'nonce-n1';");
});
