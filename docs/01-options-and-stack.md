# Options & recommended stack

## What the app has to do

From the brief, in priority order:

1. **Speed.** Open the app and recent entries are already on screen. Tap **+** and you are typing in a new entry dated today, with the keyboard up.
2. **Sync across iPhone and MacBooks**, without thinking about it.
3. **$0 to build and run** (or close to it). One user.
4. **Day One's look and feel**: a date-first timeline, a calm writing surface.

## Before building: what is already free

| Option | Cost | Why it isn't enough on its own |
| --- | --- | --- |
| Apple Notes | Free (iCloud) | Fast and synced, but it's a notes list, not a journal: no date-first timeline, no "on this day". |
| Apple Journal | Free (iCloud) | Now on iPhone, iPad **and Mac** (macOS 26). Worth trying for a week. It's Apple's design rather than yours, it's built around suggestions and prompts rather than quick jotting, and some people report flaky Mac sync. |
| Day One (free tier) | Free | One journal. The paid tier (now called Silver) is **$49.99/yr**. |

Building your own gets you exactly the interaction you want, data you own, and no subscription.

## The build options

| | A. Native SwiftUI + CloudKit | **B. Local-first PWA + Cloudflare** ✅ | C. PWA + Supabase / Firebase | D. Native, free signing + iCloud Drive files |
| --- | --- | --- | --- | --- |
| **Cost** | **$99/yr** Apple Developer Program | **$0** | $0 | $0 |
| **Sync** | iCloud private database; uses your iCloud storage; no server | Own tiny sync API; seconds; syncs on open, after edits, and every 20 s while open | Realtime built in | iCloud Drive file sync (eventual, can lag minutes) |
| **Open → typing** | Best: native, widgets, Lock Screen, Action Button, Siri | Very fast: opens from disk, ~20 KB of JS | Slower: SDKs add 50–150 KB | Native |
| **Where it runs** | iPhone, iPad, Mac (Catalyst / native) | Any browser: iPhone (Home Screen), Mac (Dock), anywhere else | Same as B | Apple only |
| **Build tooling** | Xcode on a Mac, Swift | Any editor, TypeScript; deploy from anywhere | Same as B | Xcode |
| **Gotchas** | Free Apple accounts can't use iCloud/CloudKit at all, and iPhone builds stop launching after **7 days** | No widgets / Lock Screen capture; iOS keyboard needs a tap on cold launch | Supabase free projects **pause after a week** without activity; Firebase ties you to Google | Re-install from Xcode **every 7 days**; fragile |

### Why not native + iCloud now

It's the "right" end-state for an Apple-only app, but:

- **iCloud needs the paid Apple Developer Program ($99/yr).** With a free Apple account, Xcode can't sign an app that uses iCloud or CloudKit, and anything you install on your iPhone expires after 7 days.
- **$99/yr is about twice Day One Silver**, which is the subscription you're trying to avoid.
- It needs Xcode on a Mac for every change, and Swift UI code can't be previewed on a phone or shared as a link.

It stays on the roadmap as an optional "native shell" once the design has proven itself (see the README).

## Recommendation: B — a local-first PWA on Cloudflare's free tier

```mermaid
flowchart LR
  subgraph iPhone["iPhone · Home Screen app"]
    A1[UI · Preact] --> A2[(IndexedDB)]
  end
  subgraph Mac["MacBook · Safari 'Add to Dock'"]
    B1[UI · Preact] --> B2[(IndexedDB)]
  end
  A2 <-- "POST /api/sync" --> W
  B2 <-- "POST /api/sync" --> W
  subgraph CF["Cloudflare (free plan)"]
    W[Worker: static app + sync API] --> D[(D1 · SQLite)]
  end
```

Every device keeps a full copy of your journal locally, so the app never waits on the network to open or save. The Worker is a sync hub and a backup.

| Layer | Choice | Why |
| --- | --- | --- |
| UI | **Preact + @preact/signals**, TypeScript, Vite | React's API in ~4 KB. The whole app is **~20 KB gzipped**, so it parses instantly on an iPhone. |
| Local data | **IndexedDB**, plus a **localStorage snapshot** of the 40 newest entries | The snapshot is read synchronously, so the timeline paints on the first frame, before the database even opens. |
| Offline & launch | **Service worker**, cache-first | The app opens from disk with no signal and never waits on the network. |
| Sync API | **Cloudflare Worker**, one endpoint | Free: 100k requests/day, no cold starts, nothing to patch. |
| Database | **Cloudflare D1** (SQLite) | Free: 5 GB, 5M row reads and 100k row writes per day. Never pauses. |
| Hosting | **Workers static assets** (same Worker) | One deploy, one URL (`mind-log.<you>.workers.dev`), free static requests. |
| Auth | One **bearer token** stored as a Worker secret | One user. You can put Cloudflare Access in front later if you want a login screen too. |
| Install | Safari **Share → Add to Home Screen** (iPhone), **File → Add to Dock** (Mac) | Own icon and window, no browser chrome. |

### Cost

| Item | Cost |
| --- | --- |
| Cloudflare Workers + D1 + hosting | $0 (free plan) |
| Domain | $0 using `*.workers.dev`; ~$10/yr if you want your own |
| Apple Developer Program | not needed |
| **Total** | **$0** |

**Usage vs. the free plan.** With the app open for two hours a day across all devices, polling every 20 s is about 360 requests. Add a few hundred more for edits and you're under 1% of the 100k/day request limit. Each sync writes only the entries that changed, so even heavy writing days stay in the hundreds of row writes against a 100k/day allowance.

### Backends I considered and passed on

- **Supabase**: excellent Postgres plus realtime, but free projects pause after 7 days without activity. A journal you skip for a week shouldn't break.
- **Firebase Firestore**: realtime and offline built in, a reasonable choice. Its SDK alone is several times the size of this whole app, which works against "opens instantly", and it locks the data model into Google.
- **PocketBase / self-hosted**: needs a VM you have to keep alive and patched.
- **Newer sync engines** (InstantDB, Triplit, Jazz…): promising, but a journal should outlive a startup's free tier.
- **A GitHub repo as the database**: free with history, but API rate limits and latency rule out "it's just there".

### What you give up with a PWA, and the mitigations

| Trade-off | Mitigation |
| --- | --- |
| No widgets, Lock Screen or Action Button capture, Siri, or share-sheet target | The **+** is in thumb reach on launch; the native shell is on the roadmap. |
| iOS only raises the keyboard after a tap, so a cold launch can't open straight into typing | One tap on **+** focuses instantly; the editor is pre-mounted so the keyboard comes up on that tap (tested). |
| Sync takes seconds, not push-instant | Syncs on open, on foreground, after every edit, and every 20 s while open. Realtime push via a Durable Object WebSocket is a small upgrade. |
| Your Cloudflare account can read entries (TLS in transit, encrypted at rest by Cloudflare, but not end-to-end) | The server treats each entry as an opaque payload, so **end-to-end encryption is a client-only change** (roadmap). |
| An iOS Shortcut that opens a URL opens Safari, not the installed app (separate storage) | Use the Home Screen icon; the native shell fixes this. |

## Sources

- Day One pricing (Silver $49.99/yr, Gold $74.99/yr): [Day One Pricing & Features Guide](https://help.dayoneapp.com/articles/1045018-day-one-pricing-features-guide), [9to5Mac on the Gold plan](https://9to5mac.com/2026/04/08/day-one-journaling-app-introduces-gold-plan-with-ai-summaries-and-daily-chat/)
- Free vs. paid Apple developer accounts (iCloud unavailable, 7-day profiles): [Apple supported capabilities](https://developer.apple.com/support/app-capabilities/), [Expo: free vs paid](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid), [Apple Developer Forums](https://developer.apple.com/forums/thread/811929)
- Cloudflare D1 free limits: [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 free-tier enforcement changelog](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/)
- Apple Journal on Mac: [9to5Mac: Journal comes to iPad and Mac](https://9to5mac.com/2025/06/17/apples-journal-app-is-coming-to-ipad-and-mac-with-big-upgrades/), [Apple Community: Mac sync reports](https://discussions.apple.com/thread/256285290)
