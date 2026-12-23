# Mind Log

A fast, private journal for iPhone and Mac. It borrows Apple Notes' speed and Day One's look, syncs between
your devices, and runs on Cloudflare's free tier, so there's no subscription.

<p>
  <img src="docs/screenshots/phone-list-light.png" width="230" alt="Timeline">
  <img src="docs/screenshots/phone-new-light.png" width="230" alt="New entry">
  <img src="docs/screenshots/phone-list-dark.png" width="230" alt="Dark mode">
</p>

- **Opens to your recent entries** in a date-first timeline, grouped by month, with "On this day".
- **+ is one tap to typing**: a new entry dated now, keyboard up. Empty entries vanish on their own.
- **Ideas tab** for notes that aren't tied to a date. Each idea keeps one version per day you change it,
  so you can read or restore how it looked earlier.
- **Topics**: a map of what you write about, how those subjects connect, and when. Worked out on your
  device from the words you use; nothing is sent anywhere. Remove words you don't care about, add your
  own topics, and manage both lists in one place.
- **Works offline** and opens from disk. Every device keeps a full local copy.
- **Syncs** iPhone ⇄ Mac through your own free Cloudflare Worker: on open, after edits, and every 20 s
  while open.
- Search with highlights, dark mode, five journal colours, serif or sans text.
- Import from **Day One** (JSON export); export to JSON or Markdown.

**Docs:** [Options & stack](docs/01-options-and-stack.md) · [Architecture](docs/02-architecture.md) ·
[Design](docs/03-design.md) · [Conventions](docs/04-conventions.md)

## Deploy your own (free, ~10 minutes)

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and Node 20+.

```bash
npm install
```

```bash
npx wrangler login
```

Create the database, then paste the `database_id` it prints into `wrangler.jsonc`. If Wrangler offers to
add it to your configuration for you, answer **No**: the config already has the binding (named `DB`), and
letting Wrangler add one creates a second, conflicting entry.

```bash
npx wrangler d1 create mind-log
```

Create the table:

```bash
npm run db:migrate
```

Build and deploy. This prints your URL, like `https://mind-log.<your-subdomain>.workers.dev`:

```bash
npm run deploy
```

Generate a sync token, then save it as a Worker secret (paste it when prompted):

```bash
openssl rand -base64 32
```

```bash
npx wrangler secret put SYNC_TOKEN
```

### Install on your devices

- **iPhone:** open the URL in Safari → Share → **Add to Home Screen**. Open Mind Log from the Home Screen →
  Settings (top right) → paste the token → **Turn on sync**.
- **Mac:** open the URL in Safari → File → **Add to Dock** (macOS Sonoma or later). Paste the token the same
  way.

Copy the token on your Mac, then paste it on your iPhone; Universal Clipboard carries it across. Each
installed copy keeps its own storage, so paste the token inside the installed app, not in a Safari tab.

To deploy changes later, run `npm run deploy` again. Installed apps download the new version on their next
launch and reload into it by themselves, waiting until no entry, search or settings sheet is open.

## Develop

```bash
npm run dev:api
```

Then, in a second terminal:

```bash
npm run dev
```

`dev:api` runs the Worker and a local D1 database on port 8787 (sync token `dev-token`, from `.dev.vars`,
which is created from `.dev.vars.example` on first run).
`dev` serves the app with hot reload on port 5173 and proxies `/api` to it. Open the printed network URL on
your iPhone (same Wi-Fi) to try it on the phone.

| Script | What it does |
| --- | --- |
| `npm test` | Unit tests: merge rules, text helpers, Day One import |
| `npm run e2e` | Builds, starts the real Worker + local D1, and drives two browser "devices" through create / edit / delete / offline / reconnect |
| `npm run typecheck` | TypeScript for app and Worker |
| `npm run screenshots` | Renders the demo at iPhone and Mac sizes into `docs/screenshots` |
| `npm run build:demo` | Single-file demo with sample entries and sync off (`dist-demo/mind-log-demo.html`) |
| `npm run icons` | Regenerates the app icons from `scripts/icon-art.mjs` |

The screenshot and e2e scripts use Playwright with Chromium (`npx playwright install chromium` if you don't
have it).

## Roadmap

**Next**
- [ ] End-to-end encryption: encrypt each entry's payload with a key derived from a passphrase (the server
      already treats it as opaque).
- [ ] Instant push: a Durable Object WebSocket so open devices update without waiting for the 20 s poll.
- [ ] Conflict copies instead of last-writer-wins when the same entry is edited on two devices offline.
- [ ] `#tags`.
- [ ] Topics by meaning: a small on-device embedding model (about 25 MB, downloaded once, on demand) so
      "run" and "jog" land in one topic; a date-range filter for the map.

**Later**
- [ ] Photos (Cloudflare R2, free up to 10 GB).
- [ ] Calendar view, multiple journals.
- [ ] **Native shell** (only if you want widgets, Lock Screen / Action Button capture, Siri, the share sheet).
      SwiftUI app with SwiftData + CloudKit, or a thin wrapper around this web app. This needs the $99/yr Apple
      Developer Program. The data model (one text field, a date, last-writer-wins) ports directly, and the
      JSON export doubles as the migration path.
