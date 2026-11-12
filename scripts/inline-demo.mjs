// Turns the demo build (dist-demo/) into one self-contained HTML file for sharing as a hosted preview.
// The host wraps the page in its own <html>/<head>, so this emits body content plus <title>/<style>.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../dist-demo/', import.meta.url);
const html = readFileSync(new URL('index.html', dir), 'utf8');
const js = html.match(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/);
const css = html.match(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/);
if (!js || !css) throw new Error('Could not find built assets in dist-demo/index.html');
const boot = html.match(/<script>([\s\S]*?)<\/script>/)[1].trim();
const code = readFileSync(new URL(js[1], dir), 'utf8').replace(/<\/script/gi, '<\\/script');
const style = readFileSync(new URL(css[1], dir), 'utf8');

const page = `<title>Mind Log</title>
<style>${style}</style>
<script>${boot}</script>
<div id="app"></div>
<script type="module">${code}</script>
`;
writeFileSync(new URL('mind-log-demo.html', dir), page);
console.log(`dist-demo/mind-log-demo.html  ${(page.length / 1024).toFixed(1)} KB`);
