// Design exploration: renders variants side by side into one contact sheet.
//   node scripts/explore.mjs <outDir>
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from './pw.mjs';

const outDir = process.argv[2] || 'docs/screenshots/explore';
mkdirSync(outDir, { recursive: true });
const server = await createServer({ mode: 'demo', server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

const BANNER = `
  .list-pane::before { background: var(--accent); }
  .list-header { margin: 0 -16px; padding: 10px 20px 18px; background: var(--accent); color: var(--accent-ink); }
  .list-header .today-line { color: inherit; opacity: .8; }
  .list-header .icon-btn { color: inherit; }
`;

async function variant(name, { accent = 'ink', dark = false, css = '' }) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addInitScript((a) => localStorage.setItem('mindlog:settings', JSON.stringify({ accent: a })), accent);
  const page = await ctx.newPage();
  await page.goto('http://localhost:5198/');
  await page.waitForSelector('.row');
  if (css) await page.addStyleTag({ content: css });
  await page.waitForTimeout(300);
  const path = `${outDir}/${name}.png`;
  await page.screenshot({ path });
  await ctx.close();
  return { name, path };
}

const shots = [];
for (const accent of ['ink', 'terracotta', 'sage', 'plum', 'graphite']) shots.push(await variant(`accent-${accent}`, { accent }));
shots.push(await variant('header-paper', {}));
shots.push(await variant('header-banner', { css: BANNER }));
shots.push(await variant('header-banner-dark', { css: BANNER, dark: true }));
shots.push(await variant('header-paper-dark', { dark: true }));

// Contact sheet
const page = await browser.newPage({ viewport: { width: 5 * 413 + 20, height: 2 * 800 }, deviceScaleFactor: 1 });
const img = (s) => `<figure><img src="data:image/png;base64,${readFileSync(s.path).toString('base64')}"><figcaption>${s.name}</figcaption></figure>`;
await page.setContent(`<style>body{margin:10px;font:600 16px system-ui;background:#ddd;display:grid;grid-template-columns:repeat(5,393px);gap:20px}figure{margin:0}img{display:block;width:393px;border-radius:12px}figcaption{padding:6px 2px}</style>${shots.map(img).join('')}`);
await page.screenshot({ path: `${outDir}/contact-sheet.png`, fullPage: true });
await browser.close();
await server.close();
console.log('done');
