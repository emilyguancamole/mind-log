// Renders web/public/icons/* from scripts/icon-art.mjs using the pre-installed Chromium.
import { writeFileSync } from 'node:fs';
import { chromium } from './pw.mjs';
import { iconSvg } from './icon-art.mjs';

const out = new URL('../web/public/icons/', import.meta.url);
writeFileSync(new URL('icon.svg', out), iconSvg({ rounded: true }));

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function png(file, size, opts) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0">${iconSvg(opts).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`,
  );
  await page.screenshot({ path: new URL(file, out).pathname, clip: { x: 0, y: 0, width: size, height: size } });
}
await png('apple-touch-icon.png', 180, {});
await png('icon-192.png', 192, {});
await png('icon-512.png', 512, {});
await png('icon-512-maskable.png', 512, { inset: 0.1 });
await browser.close();
console.log('icons written');
