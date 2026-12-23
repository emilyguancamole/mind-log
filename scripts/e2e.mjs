// End-to-end: real Worker + local D1 via `wrangler dev`, two isolated browser profiles = two devices.
//   npm run build && npm run e2e
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from './pw.mjs';

const PORT = 8788;
const BASE = `http://127.0.0.1:${PORT}`;
const PERSIST = '.wrangler/e2e';
const TOKEN = 'dev-token'; // from .dev.vars
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`);
  if (!cond) failures++;
};

if (!existsSync('.dev.vars')) copyFileSync('.dev.vars.example', '.dev.vars');
rmSync(PERSIST, { recursive: true, force: true });
execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'mind-log', '--local', '--persist-to', PERSIST], {
  stdio: 'ignore',
});
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', PERSIST], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
});
let devLog = '';
dev.stdout.on('data', (d) => (devLog += d));
dev.stderr.on('data', (d) => (devLog += d));
const stop = () => {
  try {
    process.kill(-dev.pid, 'SIGTERM');
  } catch {}
};
process.on('exit', stop);

async function waitFor(fn, ms = 30_000, step = 250) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await fn()) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}

if (!(await waitFor(async () => (await fetch(`${BASE}/api/health`)).ok, 60_000))) {
  console.error(devLog);
  throw new Error('wrangler dev did not start');
}

// ---------- API ----------
console.log('API');
const sync = (body, token = TOKEN) =>
  fetch(`${BASE}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
ok((await sync({ cursor: 0, changes: [] }, 'wrong')).status === 401, 'rejects a wrong token');
ok((await sync({ cursor: 0, changes: [{ id: '../x', updatedAt: 1, deleted: false, payload: '' }] })).status === 400, 'rejects invalid ids');
const payload = (text) => JSON.stringify({ text, date: 1, createdAt: 1 });
let r = await (await sync({ cursor: 0, changes: [{ id: 'api-1', updatedAt: 100, deleted: false, payload: payload('v100') }] })).json();
ok(r.changes.length === 1 && r.cursor === 1, 'accepts a new entry and assigns seq 1');
r = await (await sync({ cursor: 1, changes: [{ id: 'api-1', updatedAt: 50, deleted: false, payload: payload('stale') }] })).json();
ok(r.changes.length === 0, 'ignores an older write (last writer wins)');
r = await (await sync({ cursor: 0, changes: [] })).json();
ok(JSON.parse(r.changes[0].payload).text === 'v100', 'server still has the newer version');
r = await (await sync({ cursor: 1, changes: [{ id: 'api-1', updatedAt: 200, deleted: true, payload: 'ignored' }] })).json();
ok(r.changes[0].deleted && r.changes[0].payload === '' && r.cursor === 2, 'stores tombstones without text');

// ---------- Two devices ----------
console.log('Two devices');
const browser = await chromium.launch();
async function device(name, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 860 });
  await ctx.addInitScript((t) => {
    if (!localStorage.getItem('mindlog:settings')) localStorage.setItem('mindlog:settings', JSON.stringify({ syncToken: t }));
  }, TOKEN);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    console.log(`  [${name}] page error:`, e.message);
    failures++;
  });
  await page.goto(BASE);
  await page.waitForSelector('.list-pane');
  return { ctx, page };
}
const poke = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const rowTitles = (page) => page.$$eval('.row-title', (els) => els.map((e) => e.textContent));

const phone = await device('iphone', { width: 393, height: 852 });
const mac = await device('mac', { width: 1280, height: 800 });

// 1. New entry on the phone: + → type → back
await phone.page.click('.fab');
ok(await phone.page.evaluate(() => document.activeElement?.classList.contains('title-input')), '+ focuses the title field immediately');
await phone.page.keyboard.type('Hello from iPhone');
await phone.page.keyboard.press('Enter');
await phone.page.keyboard.type('Written on the train.');
await phone.page.click('.back-btn');
ok((await rowTitles(phone.page)).includes('Hello from iPhone'), 'entry appears in the phone timeline');

// 2. It reaches the Mac
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return (await rowTitles(mac.page)).includes('Hello from iPhone');
  }),
  'entry syncs to the Mac',
);

// 3. Edit on the Mac, see it on the phone
await mac.page.click('.row-btn:has-text("Hello from iPhone")');
await mac.page.click('.body-input');
await mac.page.keyboard.press('End');
await mac.page.keyboard.type(' Edited on the Mac.');
await mac.page.keyboard.press('Escape');
ok(
  await waitFor(async () => {
    await poke(phone.page);
    return (await phone.page.textContent('.list-pane')).includes('Edited on the Mac.');
  }),
  'edit syncs back to the phone',
);

// 4. Empty notes are discarded (Apple Notes behaviour)
const before = (await rowTitles(phone.page)).length;
await phone.page.click('.fab');
await phone.page.click('.back-btn');
ok((await rowTitles(phone.page)).length === before, 'an untouched new entry is discarded');

// 5. Delete on the phone → gone on the Mac
await phone.page.click('.row-btn:has-text("Hello from iPhone")');
await phone.page.click('[aria-label="More actions"]');
await phone.page.click('.menu .danger');
await phone.page.click('.confirm-action');
ok(!(await rowTitles(phone.page)).includes('Hello from iPhone'), 'delete removes it locally');
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return !(await rowTitles(mac.page)).includes('Hello from iPhone');
  }),
  'delete syncs to the Mac',
);

// 6. Offline launch from the service worker + offline edits sync later
await mac.page.click('.icon-btn.accent');
await mac.page.keyboard.type('Offline thought');
await mac.page.keyboard.press('Escape');
await mac.page.waitForTimeout(500);
await phone.page.evaluate(() => navigator.serviceWorker.ready);
await phone.page.reload();
await phone.page.waitForTimeout(300);
await phone.ctx.setOffline(true);
await phone.page.reload();
ok(await phone.page.waitForSelector('.list-pane', { timeout: 5000 }).then(() => true, () => false), 'app launches with no network (service worker)');
await phone.page.click('.fab');
await phone.page.keyboard.type('Written in airplane mode');
await phone.page.click('.back-btn');
await phone.page.waitForTimeout(2000);
await phone.ctx.setOffline(false);
await phone.page.evaluate(() => window.dispatchEvent(new Event('online')));
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return (await rowTitles(mac.page)).includes('Written in airplane mode');
  }),
  'offline entry syncs once back online',
);
ok(
  await waitFor(async () => {
    await poke(phone.page);
    return (await rowTitles(phone.page)).includes('Offline thought');
  }),
  'phone catches up on what the Mac wrote',
);

// 7. Ideas: a separate tab, synced, with per-day history that can be restored
console.log('Ideas');
await phone.page.click('[role="tab"]:has-text("Ideas")');
await phone.page.click('.fab');
await phone.page.keyboard.type('Garden plan');
await phone.page.keyboard.press('Enter');
await phone.page.keyboard.type('Tomatoes by the fence.');
await phone.page.click('.back-btn');
ok((await rowTitles(phone.page)).includes('Garden plan'), 'new idea appears under Ideas');
await phone.page.click('[role="tab"]:has-text("Journal")');
ok(!(await rowTitles(phone.page)).includes('Garden plan'), 'and not in the Journal timeline');
await mac.page.click('[role="tab"]:has-text("Ideas")');
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return (await rowTitles(mac.page)).includes('Garden plan');
  }),
  'idea syncs to the Mac as an idea',
);
// An idea last edited two days ago, pushed by "another device" through the API.
const twoDaysAgo = Date.now() - 2 * 86_400_000;
await sync({
  cursor: 0,
  changes: [
    {
      id: 'idea-old',
      updatedAt: twoDaysAgo,
      deleted: false,
      payload: JSON.stringify({ kind: 'idea', text: 'Reading list\nfirst draft', date: twoDaysAgo, createdAt: twoDaysAgo }),
    },
  ],
});
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return (await rowTitles(mac.page)).includes('Reading list');
  }),
  'older idea arrives',
);
await mac.page.click('.row-btn:has-text("Reading list")');
await mac.page.click('.body-input');
await mac.page.keyboard.press('ControlOrMeta+End');
await mac.page.keyboard.type(' plus today');
await mac.page.keyboard.press('Escape');
ok(
  await waitFor(async () => (await mac.page.textContent('.editor-pane .date-line'))?.includes('1 earlier version')),
  'editing it on a later day keeps the earlier day as one version',
);
await mac.page.click('.editor-pane .date-line');
await mac.page.click('.version-list .row-btn >> nth=1');
ok((await mac.page.textContent('.version-text')).includes('first draft'), 'the earlier version is readable');
await mac.page.click('.sheet-foot .pill-btn');
ok((await mac.page.innerText('.body-input')) === 'first draft', 'restore brings back the earlier text');
await phone.page.click('[role="tab"]:has-text("Ideas")');
ok(
  await waitFor(async () => {
    await poke(phone.page);
    const row = await phone.page.$('.row-btn:has-text("Reading list")');
    const text = row ? await row.textContent() : '';
    return text.includes('first draft') && text.includes('earlier version');
  }),
  'restored text and its history sync to the phone',
);
await phone.page.click('[role="tab"]:has-text("Journal")');

// 8. Day One import: titles lose their "#", and re-importing repairs entries an earlier version left with one
console.log('Day One import');
const imported = Date.parse('2024-03-01T14:30:00Z');
await sync({
  cursor: 0,
  changes: [{ id: 'dayone-old', updatedAt: imported, deleted: false, payload: payload('# Old import\n\nEdited since') }],
});
const macText = async (title) => {
  await mac.page.click(`.row-btn:has-text("${title}")`);
  // Line by line: innerText reports a blank line as two newlines.
  const lines = await mac.page.$$eval('.body-input > div', (els) => els.map((e) => e.textContent));
  return [await mac.page.inputValue('.title-input'), ...lines].join('\n');
};
ok(
  await waitFor(async () => {
    await poke(phone.page);
    return (await rowTitles(phone.page)).includes('Old import');
  }),
  'entry from an earlier import is on the phone',
);
await mac.page.click('[role="tab"]:has-text("Journal")');
const creationDate = new Date(imported).toISOString();
await phone.page.click('[aria-label="Settings"]');
await phone.page.setInputFiles('input[type="file"]', {
  name: 'Journal.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      entries: [
        { uuid: 'OLD', creationDate, modifiedDate: creationDate, text: '# Old import\n\nOriginal' },
        { uuid: 'NEW', creationDate, modifiedDate: creationDate, text: '# New import\n\nWalk' },
      ],
    }),
  ),
});
ok(
  await waitFor(async () => {
    await poke(mac.page);
    return (await rowTitles(mac.page)).includes('New import');
  }),
  'imported entry syncs to the Mac',
);
ok((await macText('New import')) === 'New import\n\nWalk', 'imported title has no "#"');
ok((await macText('Old import')) === 'Old import\n\nEdited since', 're-import removes the old "#" and keeps edits');

// 9. Formatting: typed Markdown turns into real formatting, and is stored as Markdown
console.log('Formatting');
{
  const { page } = mac;
  const kb = page.keyboard;
  const body = () => page.$eval('.body-input', (e) => e.innerHTML);
  const stored = async (title) => {
    const { changes } = await (await sync({ cursor: 0, changes: [] })).json();
    return changes.map((c) => (c.payload ? JSON.parse(c.payload).text : '')).find((t) => t.startsWith(title));
  };
  const saves = async (title, expected, msg) => {
    const pass = await waitFor(async () => (await stored(title)) === expected, 8000);
    ok(pass, msg);
    if (!pass) console.log('    got', JSON.stringify(await stored(title)), '\n    dom', await body());
  };
  const start = async (title) => {
    await kb.press('Escape');
    await page.click('.icon-btn.accent');
    await kb.type(title);
    await kb.press('Enter');
  };
  await page.click('[role="tab"]:has-text("Journal")');

  await start('Fmt one');
  await kb.type('- milk');
  await kb.press('Enter');
  await kb.type('eggs');
  await kb.press('Enter');
  await kb.press('Enter');
  await kb.type('Then **very bold** and *slanted* and ***both*** end, 2 * 3 * 4 <b>');
  await kb.press('Enter');
  await kb.press('Enter');
  await kb.type('* last');
  ok((await page.$$('.body-input li')).length === 3, '"- " and "* " become bullets, Return continues the list');
  // Computed style, because browsers differ in the tags they use.
  const [bold, italic] = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('.body-input'), NodeFilter.SHOW_TEXT);
    const found = [[], []];
    while (walker.nextNode()) {
      const s = getComputedStyle(walker.currentNode.parentElement);
      if (s.fontWeight >= 600) found[0].push(walker.currentNode.data);
      if (s.fontStyle === 'italic') found[1].push(walker.currentNode.data);
    }
    return found.map(String);
  });
  ok(bold === 'very bold,both' && italic === 'slanted,both', '** makes bold, * makes italic, and typing carries on plain');
  if (bold !== 'very bold,both') console.log('    dom', await body());
  const one = 'Fmt one\n- milk\n- eggs\nThen **very bold** and *slanted* and ***both*** end, 2 * 3 * 4 <b>\n\n- last';
  await saves('Fmt one', one, 'stored as Markdown');

  await kb.press('Escape');
  await page.reload();
  await page.click('.row-btn:has-text("Fmt one")');
  ok((await page.$$('.body-input li')).length === 3 && (await page.$$('.body-input b')).length === 2, 'formatting is back after a reload');
  await page.click('.body-input li >> nth=2');
  await kb.press('End');
  await kb.type('!');
  await saves('Fmt one', one + '!', 'editing leaves the rest of the text untouched');

  for (let i = 0; i < 'last!'.length; i++) await kb.press('ArrowLeft'); // Home doesn't move the caret on macOS
  await kb.press('Backspace');
  await saves('Fmt one', one.replace('- last', 'last') + '!', 'Backspace at the start of a bullet removes the bullet');

  // Copy everything (as Markdown) and paste it into the middle of a line in another entry.
  await page.evaluate(() => {
    window.copied = new DataTransfer();
    getSelection().selectAllChildren(document.querySelector('.body-input'));
    document.querySelector('.body-input').dispatchEvent(new ClipboardEvent('copy', { clipboardData: window.copied, bubbles: true, cancelable: true }));
  });
  const copied = await page.evaluate(() => window.copied.getData('text/plain'));
  ok('Fmt one\n' + copied === one.replace('- last', 'last') + '!', 'copy gives Markdown');
  await start('Fmt two');
  await kb.type('xy');
  await kb.press('ArrowLeft');
  const paste = (text) =>
    page.evaluate((t) => {
      const d = new DataTransfer();
      d.setData('text/plain', t);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
    }, text);
  await paste('one **b**\n\ntwo');
  await saves('Fmt two', 'Fmt two\nxone **b**\n\ntwoy', 'multi-line paste keeps lines and formatting');

  await start('Fmt three');
  await paste('- a\n- *b*\nplain <img src=x onerror=alert(1)>');
  await saves('Fmt three', 'Fmt three\n- a\n- *b*\nplain <img src=x onerror=alert(1)>', 'pasted lists work and HTML stays text');

  await start('Fmt four');
  await kb.type('one ');
  await kb.press('ControlOrMeta+b');
  await kb.type('two');
  await kb.press('ControlOrMeta+b');
  await kb.type(' three');
  await kb.press('ControlOrMeta+u');
  await kb.type(' four');
  await saves('Fmt four', 'Fmt four\none **two** three four', 'the bold shortcut works; underline is ignored');
  await page.click('.row-btn:has-text("Fmt two")');
  await page.click('.body-input');
  for (let i = 0; i < 5; i++) await kb.press('ControlOrMeta+z');
  ok(!(await body()).includes('three'), 'undo never brings in text from another entry');
  await saves('Fmt two', 'Fmt two\nxone **b**\n\ntwoy', 'and leaves this one alone');

  await start('Fmt nested');
  await kb.type('- a');
  await kb.press('Tab'); // nothing above to nest under
  await kb.press('Enter');
  await kb.press('Tab');
  await kb.type('b');
  await kb.press('Enter');
  await kb.type('- c'); // nesting without a Tab key (iPhone)
  await kb.press('Enter');
  await kb.press('Shift+Tab');
  await kb.type('d');
  await kb.press('Enter');
  await kb.press('Enter'); // Return on an empty nested bullet moves it out
  await kb.type('e');
  const nested = 'Fmt nested\n- a\n  - b\n    - c\n  - d\n- e';
  await saves('Fmt nested', nested, 'Tab, Shift+Tab, "- " and Return nest and un-nest bullets');
  await kb.press('Escape');
  await page.reload();
  await page.click('.row-btn:has-text("Fmt nested")');
  await page.click('.body-input li:has-text("d")');
  await kb.press('ArrowRight');
  await kb.press('ArrowLeft');
  await kb.press('ArrowLeft');
  await kb.press('Backspace');
  await saves('Fmt nested', nested.replace('  - d', '- d'), 'after a reload, Backspace moves a nested bullet out one level');

  await start('Fmt paste');
  await paste('- a\n  - b\n    - c\n- d');
  await saves('Fmt paste', 'Fmt paste\n- a\n  - b\n    - c\n- d', 'pasted nested lists stay nested');

  await start('Fmt five');
  await kb.type('- ');
  await kb.press('Backspace');
  await kb.press('Backspace');
  ok(await page.evaluate(() => document.activeElement.classList.contains('title-input')), 'Backspace leaves an empty bullet, then goes back to the title');
  await kb.press('Escape');
}

// 10. Topics: recurring words become a map; a topic lists its entries; custom and excluded words sync
console.log('Topics');
const DAY = 86_400_000;
await sync({
  cursor: 0,
  changes: [
    ['topic-1', 'Garden\nPlanted tomatoes with Priya.', 40],
    ['topic-2', 'Garden again\nThe tomatoes are up. Priya helped.', 20],
    ['topic-3', 'Priya came by\nWe sat in the garden.', 5],
  ].map(([id, text, daysAgo]) => {
    const t = Date.now() - daysAgo * DAY;
    return { id, updatedAt: t, deleted: false, payload: JSON.stringify({ text, date: t, createdAt: t }) };
  }),
});
await waitFor(async () => {
  await poke(mac.page);
  return (await rowTitles(mac.page)).includes('Priya came by');
});
const topicLabels = (page) => page.$$eval('.topic-label', (els) => els.map((e) => e.textContent));
await mac.page.keyboard.press('Escape');
await mac.page.click('[aria-label="Topics"]');
await mac.page.waitForSelector('.topic-node');
const labels = await topicLabels(mac.page);
ok(['garden', 'Priya', 'tomatoes'].every((t) => labels.includes(t)), 'recurring words and names appear as topics');
await mac.page.click('.topic-node:has-text("garden")');
ok((await mac.page.textContent('.topic-detail h3')) === 'garden' && (await mac.page.$$('.topic-detail .row')).length === 4, 'a topic lists the entries and ideas that mention it'); // the three above + the "Garden plan" idea
ok((await mac.page.$$eval('.chip', (els) => els.map((e) => e.textContent))).some((t) => t.startsWith('Priya')), 'and the topics it is written about with');
await mac.page.click('.topic-detail .row-btn:has-text("Priya came by")');
ok((await mac.page.inputValue('.title-input')) === 'Priya came by', 'opening an entry from a topic shows it in the editor');
await mac.page.click('.editor-pane .back-btn:has-text("Topics")');
ok(await mac.page.isVisible('.topic-detail'), 'Back returns to the topic');
await mac.page.click('.topic-hide');
ok(
  await waitFor(async () => !(await topicLabels(mac.page)).includes('garden') && (await mac.page.textContent('.topics-foot'))?.includes('1 excluded')),
  '"Remove from topics" takes a topic off the map',
);
const terms = (page, title) => page.$$eval(`.terms[aria-label="${title}"] .term-text`, (els) => els.map((e) => e.textContent));
await mac.page.click('[aria-label="Manage topics"]');
ok((await terms(mac.page, 'Excluded words')).join() === 'garden', 'Manage topics lists what is excluded');
await mac.page.fill('[aria-label="Add a topic"]', '  #came   by ');
await mac.page.keyboard.press('Enter');
ok(
  await waitFor(async () => (await mac.page.$$eval('.topic-node.is-custom .topic-label', (els) => els.map((e) => e.textContent))).join() === 'came by'),
  'a custom topic is on the map even when one entry mentions it',
);
ok((await mac.page.textContent('.terms[aria-label="Custom topics"] .term')) === 'came by1', 'and is listed with its entry count');
await phone.page.click('[aria-label="Close settings"]'); // left open by the import above
ok(
  await waitFor(async () => {
    await poke(phone.page);
    const { changes } = await (await sync({ cursor: 0, changes: [] })).json();
    return changes.some((c) => c.id === 'config-topics' && JSON.parse(c.payload).kind === 'config');
  }),
  'both lists are stored on the server',
);
await phone.page.click('[aria-label="Topics"]');
ok(
  await waitFor(async () => {
    await poke(phone.page);
    const seen = await topicLabels(phone.page);
    return seen.includes('came by') && !seen.includes('garden');
  }, 8000),
  'and reach the phone',
);
await phone.page.click('[aria-label="Manage topics"]');
ok((await terms(phone.page, 'Custom topics')).join() === 'came by' && (await terms(phone.page, 'Excluded words')).join() === 'garden', 'where Manage topics shows the same lists');
await phone.page.click('.sheet [aria-label="Close"]');
await phone.page.click('.topics-bar .back-btn');
ok(await waitFor(async () => !(await phone.page.$('.app.is-topics'))), 'Back returns to the journal on the phone');
ok(!(await rowTitles(phone.page)).some((t) => t.includes('excluded')), 'and the lists never show up as an entry');
await mac.page.click('[aria-label="Remove garden"]');
await mac.page.click('[aria-label="Remove came by"]');
await mac.page.keyboard.press('Escape');
ok(
  await waitFor(async () => !(await mac.page.$('.sheet')) && (await topicLabels(mac.page)).join() === labels.join()),
  'taking them off both lists puts the map back as it was',
);
await mac.page.click('.topics-bar [role="tab"]:has-text("Over time")');
ok((await mac.page.$$('.topic-time li')).length === labels.length, 'Over time lists the same topics by period');
await mac.page.click('[aria-label="Close topics"]');

// 11. Launch speed: time from navigation to first entry row painted (local, warm cache)
await phone.page.reload();
await phone.page.waitForSelector('.row-title');
await phone.page.waitForTimeout(300);
const t = await phone.page.evaluate(() => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0];
  const rendered = performance.getEntriesByName('mindlog:first-render')[0];
  return { fcp: Math.round(paint?.startTime ?? -1), list: Math.round(rendered?.startTime ?? -1) };
});
console.log(`  ℹ warm launch: timeline rendered at ${t.list} ms, first paint at ${t.fcp} ms (desktop Chromium, from service-worker cache)`);

// 12. A new deploy reloads the app by itself, but never while an entry is open
console.log('App update');
const builtSw = readFileSync('dist/sw.js', 'utf8');
const deploy = async (page, version) => {
  writeFileSync('dist/sw.js', builtSw.replace(/VERSION = '[^']*'/, `VERSION = '${version}'`));
  await waitFor(async () => (await (await fetch(`${BASE}/sw.js`)).text()).includes(version));
  await page.evaluate(() => {
    window.oldPage = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => (window.tookOver = true));
    return navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => {});
  });
};
const reloaded = (page) => waitFor(() => page.evaluate(() => !window.oldPage), 10_000);
try {
  const { page } = phone;
  await page.click('.fab');
  await page.keyboard.type('Mid-update');
  await deploy(page, 'e2e-1');
  ok(await waitFor(() => page.evaluate(() => window.tookOver), 10_000), 'new service worker takes over');
  await page.waitForTimeout(1000);
  await page.keyboard.type(' thought');
  ok(
    await page.evaluate(() => window.oldPage && document.querySelector('.title-input').value === 'Mid-update thought'),
    'an open entry is not interrupted',
  );
  // Close and go to the background in the same tick: the entry's write is still in flight.
  await page.evaluate(() => {
    document.querySelector('.back-btn').click();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  ok(await reloaded(page), 'reloads in the background once the entry is closed');
  await page.waitForSelector('.row-title');
  ok((await rowTitles(page)).includes('Mid-update thought'), 'the entry survives the reload');
  await deploy(page, 'e2e-2').catch(() => {}); // the reload can cut the evaluate short
  ok(await reloaded(page), 'an idle app reloads straight away');
} finally {
  writeFileSync('dist/sw.js', builtSw);
}

await browser.close();
stop();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
process.exit(failures ? 1 : 0);
