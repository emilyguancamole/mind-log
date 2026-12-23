// Renders the demo build at iPhone and Mac sizes, light + dark, for design review.
//   node scripts/screenshots.mjs [outDir] [scale]
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from './pw.mjs';

const outDir = process.argv[2] || 'docs/screenshots';
const scale = Number(process.argv[3] || 2);
mkdirSync(outDir, { recursive: true });

const server = await createServer({ mode: 'demo', server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = 'http://localhost:5199/';
const browser = await chromium.launch();

const only = process.argv[4];
async function shoot(name, { width, height, dark = false, setup }) {
  if (only && !name.includes(only)) return;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: dark ? 'dark' : 'light',
    hasTouch: width < 860,
  });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector('.row');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  if (setup) await setup(page);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  await ctx.close();
  console.log('wrote', name);
}

const phone = { width: 393, height: 852 };
const mac = { width: 1280, height: 800 };
const openFirst = (p) => p.click('.row-btn >> nth=0');
const openNew = async (p) => {
  await p.click('.fab');
  await p.keyboard.type('Rainy Thursday');
};
const search = async (p) => {
  await p.fill('#search', 'coffee');
};

await shoot('phone-list-light', { ...phone });
await shoot('phone-list-dark', { ...phone, dark: true });
await shoot('phone-entry-light', { ...phone, setup: openFirst });
await shoot('phone-entry-dark', { ...phone, dark: true, setup: openFirst });
await shoot('phone-new-light', { ...phone, setup: openNew });
await shoot('phone-search-light', { ...phone, setup: search });
await shoot('phone-settings-light', { ...phone, setup: (p) => p.click('[aria-label="Settings"]') });
await shoot('phone-delete-confirm-light', {
  ...phone,
  setup: async (p) => {
    await openFirst(p);
    await p.click('[aria-label="More actions"]');
    await p.click('.menu .danger');
  },
});
await shoot('phone-empty-light', {
  ...phone,
  setup: async (p) => {
    await p.click('[aria-label="Settings"]');
    await p.click('.pill-btn.danger');
    await p.click('.confirm-action');
    await p.click('[aria-label="Close settings"]');
  },
});
const ideasTab = (p) => p.click('[role="tab"]:has-text("Ideas")');
const openIdea = async (p) => {
  await ideasTab(p);
  await p.click('.row-btn >> nth=0');
};
const openIdeaHistory = async (p) => {
  await openIdea(p);
  await p.click('.editor-pane .date-line');
};
await shoot('phone-ideas-light', { ...phone, setup: ideasTab });
await shoot('phone-ideas-dark', { ...phone, dark: true, setup: ideasTab });
await shoot('phone-idea-light', { ...phone, setup: openIdea });
await shoot('phone-idea-history-light', { ...phone, setup: openIdeaHistory });
await shoot('phone-idea-version-light', {
  ...phone,
  setup: async (p) => {
    await openIdeaHistory(p);
    await p.click('.version-list .row-btn >> nth=1');
  },
});
await shoot('mac-ideas-light', { ...mac, setup: openIdea });
await shoot('mac-ideas-history-dark', { ...mac, dark: true, setup: openIdeaHistory });
const topics = (p) => p.click('[aria-label="Topics"]');
const topic = (name) => async (p) => {
  await topics(p);
  await p.click(`.topic-node:has-text("${name}")`);
};
const overTime = async (p) => {
  await topics(p);
  await p.click('.topics-bar [role="tab"]:has-text("Over time")');
};
const CUSTOM = ['half marathon', 'knee'];
const EXCLUDED = ['work', 'evening', 'first'];
const add = async (p, field, term) => {
  await p.fill(`[aria-label="${field}"]`, term);
  await p.keyboard.press('Enter');
};
/** A journal with two custom topics and three excluded words, as it looks after some tidying. */
const tidied = async (p) => {
  await topics(p);
  await p.click('[aria-label="Manage topics"]');
  for (const term of CUSTOM) await add(p, 'Add a topic', term);
  for (const term of EXCLUDED) await add(p, 'Exclude a word', term);
};
const customTopic = async (p) => {
  await tidied(p);
  await p.click('.sheet [aria-label="Close"]');
  await p.click('.topic-node:has-text("knee")');
};
await shoot('phone-topics-light', { ...phone, setup: topics });
await shoot('phone-topics-dark', { ...phone, dark: true, setup: topics });
await shoot('phone-topic-light', { ...phone, setup: topic('garden') });
await shoot('phone-topics-time-light', { ...phone, setup: overTime });
await shoot('mac-topics-light', { ...mac, setup: topic('Priya') });
await shoot('mac-topics-dark', { ...mac, dark: true, setup: topics });
await shoot('mac-topics-time-light', { ...mac, setup: overTime });
await shoot('phone-topics-manage-light', { ...phone, setup: tidied });
await shoot('mac-topics-manage-light', { ...mac, setup: tidied });
await shoot('mac-topics-custom-dark', { ...mac, dark: true, setup: customTopic });
await shoot('mac-light', { ...mac, setup: openFirst });
await shoot('mac-dark', { ...mac, dark: true, setup: openFirst });

await browser.close();
await server.close();
