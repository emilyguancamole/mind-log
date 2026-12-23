# Architecture

```
web/                     the app (Preact + TypeScript, built by Vite)
  src/main.tsx           boot order (tuned for launch speed)
  src/store.ts           in-memory state (signals), actions, launch snapshot
  src/db.ts              IndexedDB (localStorage fallback)
  src/sync.ts            when and how to sync
  src/sync-merge.ts      pure merge logic (unit tested)
  src/lib/versions.ts    per-day version history rules for ideas (unit tested)
  src/lib/topics.ts      topic extraction and links for the Topics screen (unit tested)
  src/lib/topic-prefs.ts custom topics and excluded words: the two lists and their rules (unit tested)
  src/lib/graph-layout.ts  places the topic map's nodes (unit tested)
  src/ui/                components: ListPane, Editor, History, Settings, Confirm, TopicsPane
  src/ui/TopicsView.tsx  the Topics screen itself, loaded on first open
  sw.template.js         service worker (precache list injected at build)
worker/                  Cloudflare Worker + D1 migrations
tests/                   unit tests (vitest)
scripts/e2e.mjs          two-device end-to-end test against `wrangler dev`
```

## Data model

```ts
interface Entry {
  id: string;         // uuid
  kind: 'journal' | 'idea';
  history?: Version[]; // ideas only: { day: 'YYYY-MM-DD', text, savedAt }, oldest first
  text: string;       // first line = title (Apple Notes style)
  date: number;       // what day the entry is "for"; defaults to now, editable (Day One style)
  createdAt: number;
  updatedAt: number;  // last-writer-wins clock
  deleted: boolean;   // tombstone, so deletions sync
  dirty: 0 | 1;       // changed locally, not yet confirmed by the server
}
```

One plain-text field keeps export, search and a future native port trivial. The editor shows it as two
fields (title + body) and joins them back with a newline.

## Journal entries and ideas

Both are the same record with a different `kind`, so storage, sync, search and export are shared.

| | Journal entry | Idea |
| --- | --- | --- |
| Belongs to | a date (`date`, editable) | no date; lives until you delete it |
| List order | by `date`, grouped by month | by last edit, grouped by month |
| History | none | one version per day it was changed |

**Per-day versions** (`lib/versions.ts`). `history` holds, for each earlier day an idea was edited, its text
as that day's editing ended. Versions are recorded lazily: the first edit on a later day saves the text
from before that edit under the day it was last touched. Typing all afternoon never creates more than one
version, and a day with no edits creates none.

- **Restore** replaces the text with an earlier version, after first saving the current text as a version,
  so restoring never loses anything.
- **Caps:** 60 versions and 300,000 characters of history per idea, oldest dropped first. This keeps the
  sync payload under the server's 1 MB limit.
- **Sync:** `kind` and `history` travel inside the opaque payload, so the server is unchanged. History is
  part of the entry, so the whole-entry last-writer-wins rule covers it too.
- **Old data:** records without `kind` are read as journal entries; journal payloads are byte-for-byte what
  they were before ideas existed.
- "Day" means the device's local calendar day.

The launch snapshot stores the newest 40 journal entries and 20 ideas without their history; history is
merged back from IndexedDB when it loads.

## Topics

The Topics screen shows what the journal is about, how those subjects relate, and when each was written
about. It is derived from the entries every time; nothing about it is stored or synced.

**How topics are found** (`lib/topics.ts`, pure):

1. Each entry is split into words. Grammar and diary filler ("today", "really", "felt") are dropped.
2. Inflections fold onto a word you actually wrote: "walked" and "walking" join "walk" if "walk" appears.
3. Two words that sit side by side in at least 80% of their entries become one topic ("olive oil").
4. A topic must recur: 2 entries, or 3 once the journal passes 30 entries. Topics are ranked by entries,
   with title words counting twice, names (capitalised mid-sentence) ×1.5, and `#tags` ×2. The top 36 are
   kept (22 on iPhone).
5. Two topics are **linked** when at least 2 entries mention both. Strength is
   `shared / √(entries A × entries B)`. Each topic keeps its 3 strongest links so the map stays readable.

**Your own say** (`lib/topic-prefs.ts`, pure). Two lists shape the map, both edited in **Manage topics**:

- **Excluded words** never become topics. "Remove from topics" on a topic adds it here. A word matches
  however it is typed ("Running" excludes the topic "run").
- **Custom topics** are always on the map if any entry mentions them, even once, and take their places
  before the ranking fills the rest. A single word matches like any other topic, inflections included. A
  phrase, or a word the reader normally skips ("morning"), is searched for in the text as typed (whole
  words, any case, plural or possessive allowed). Custom topics are drawn with an outline.
- A term is on one list at a time; if both are somehow set, excluding wins. Each list holds up to 200 terms.

The lists are stored as one **settings record**: an entry with `kind: 'config'`, id `config-topics`, whose
text is the JSON `{excluded, custom}`. It uses the same storage and sync as entries, so both lists reach
every device with no server change, and it is filtered out of every list, search, export of entries and
the topic analysis itself. Its sync payload is `{kind: 'config', config}` with no `text` or `date`, which
app versions from before this feature reject, so an old client skips it instead of showing it as an entry.
Conflicts are last-writer-wins on the whole record: two devices editing the lists while both are offline
keep the later edit. JSON export includes the lists (`topics`), and import adds them to what is here.

**When** comes from the entry dates (ideas: last edit). On the map a topic is coloured by its median
mention; "Over time" and each topic's detail show the full spread by month, quarter or year.

**Layout** (`lib/graph-layout.ts`, pure): a small force-directed layout (links attract, everything else
repels, a pull to the middle shaped like the screen), then a pass that separates any circle or label that
still overlaps. It is deterministic, so the map only changes when the journal does.

**Cost.** None of this is on the launch path:

- `ui/TopicsView.tsx` and both lib files are a separate chunk (about 10 KB gzipped), fetched the first time
  Topics is opened and precached by the service worker so it works offline.
- Reading an entry into words is cached per entry object. Entries are immutable, so only new or edited
  entries are re-read. The first read runs in 8 ms slices so a long journal never freezes the screen.
- Nothing is recomputed while an entry is open on top of the screen (no work per keystroke).
- Measured in Node: 500 entries of 180 words take about 40 ms to read (once) and 55 ms to build the map;
  3,000 entries take about 180 ms and 200 ms.

**Limits.** This is word statistics, not understanding: "run" and "jog" are different topics, and a word
with two meanings is one topic. Excluded words and custom topics (above) are the manual correction. If
that is not enough, the next step is sentence embeddings; see the README roadmap.

## Launch path (the "open the app" moment)

| Step | What happens | Blocking? |
| --- | --- | --- |
| 1 | Service worker serves `index.html` + JS/CSS from disk | no network |
| 2 | Inline script applies theme/colour from localStorage | sync, before paint (no flash) |
| 3 | `bootFromSnapshot()` reads the 40 newest entries from localStorage | sync, ~1 ms |
| 4 | First render: the timeline is on screen | measured at **~22 ms** after navigation (desktop Chromium, warm) |
| 5 | IndexedDB loads everything, merges newer-wins with the snapshot | async |
| 6 | Sync starts | async |

Tapping **+** creates the entry in memory and focuses the title field **inside the tap handler**. iOS only
raises the keyboard for `focus()` calls made during a user gesture, which is why the editor stays mounted
(parked off-screen) instead of being rendered after the tap. A new entry isn't saved until it has a
character in it, and leaving it empty discards it, as in Apple Notes.

## Write path

```
keystroke → (350 ms debounce) → store + IndexedDB → (1.5 s debounce) → POST /api/sync
```

The editor uses uncontrolled fields, so typing never re-renders the list. The body is a `contenteditable`
that shows bullets, bold and italic, but entries are always stored as Markdown text (`lib/markdown.ts`,
`ui/rich-text.ts`). When the app is hidden
(you switch apps or lock the phone), it immediately flushes the editor and sends a `keepalive` sync, because
iOS can suspend a backgrounded web app at any time.

## Sync protocol

One endpoint, one round trip:

```http
POST /api/sync
Authorization: Bearer <token>

{ "cursor": 41, "changes": [ { "id": "…", "updatedAt": 1763000000000, "deleted": false, "payload": "{…}" } ] }
→ { "cursor": 44, "more": false, "changes": [ …every row with seq > 41… ] }
```

- **Push and pull together.** The server applies the client's changes, then returns everything after the
  client's cursor, including the echo of what was just pushed, which confirms it.
- **`seq`** is a server-side counter bumped on every accepted write. A device only ever asks "what changed
  after N?", so it catches up from any point with no clock comparisons on the server.
- **Last writer wins per entry**, on `updatedAt`. Local edits use `max(Date.now(), previous + 1)`, so an edit
  made on top of a synced version always wins even if this device's clock is a little behind.
- **Tombstones**: deletes sync as `deleted: true` with an empty payload, so the text is actually removed
  from the server.
- **Opaque payload**: the server never parses entry content. End-to-end encryption can be added by
  encrypting `payload` on the client (a key derived from a passphrase with WebCrypto) without touching the
  server.
- **Paging**: 500 rows per response, `more: true` loops. A brand-new device downloads everything this way.

**When it syncs:** at launch; whenever the app comes to the foreground or regains focus; when the network
comes back; 1.5 s after an edit; every 20 s while visible. Switching from Mac to iPhone triggers the
foreground sync, so the entry you just wrote is there by the time you look.

**Conflicts:** if you edit the *same* entry on two devices before either syncs, the later edit wins the
whole entry. For one person this is rare. Keeping a "conflicted copy" instead is on the roadmap.

## Server

```sql
CREATE TABLE entries (id TEXT PRIMARY KEY, updated_at INTEGER, deleted INTEGER, payload TEXT, seq INTEGER);
CREATE INDEX entries_seq ON entries (seq);

-- each change in the request, inside one D1 batch (transaction):
INSERT INTO entries (id, updated_at, deleted, payload, seq)
VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(seq), 0) + 1 FROM entries))
ON CONFLICT(id) DO UPDATE SET … WHERE excluded.updated_at > entries.updated_at;
```

- The token is compared in constant time (both sides SHA-256 hashed, then `timingSafeEqual`).
- Input limits: 500 changes per request, ~1 MB per entry, strict id format.
- Static files are served by Workers static assets. Only `/api/*` runs Worker code, so loading the app
  costs nothing against the free request allowance.

## Failure modes

| Situation | What happens |
| --- | --- |
| No signal | App opens and saves normally; sync status shows "Offline"; it catches up when the network returns (tested). |
| Wrong or missing token | Server returns 401; Settings says the token was rejected; nothing local is lost. |
| Cloudflare down | Same as offline. |
| iOS clears the app's storage | Re-enter the token; the next sync re-downloads everything from D1. |
| Same entry edited on two devices at once | Later edit wins (see Conflicts). |
| Lost your phone | Rotate the token with `npx wrangler secret put SYNC_TOKEN` so the old device can't sync any more, then paste the new token on your other devices. |

## Testing

- `npm test`: unit tests for title/preview/search helpers, the merge rules (newer wins, in-flight edits stay
  dirty, tombstones), and Day One / JSON import.
- `npm run e2e`: starts the real Worker with a local D1, then drives two isolated browser profiles (a phone-
  sized one and a Mac-sized one): create → syncs, edit → syncs back, delete → syncs, empty note discarded,
  offline launch from the service worker, offline edits sync after reconnecting. Also checks auth, input
  validation and last-writer-wins at the API level.
