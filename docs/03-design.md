# Design

<p>
  <img src="screenshots/phone-list-light.png" width="240" alt="Timeline, light">
  <img src="screenshots/phone-entry-light.png" width="240" alt="Entry, light">
  <img src="screenshots/phone-list-dark.png" width="240" alt="Timeline, dark">
</p>

## Principles

1. **Zero to typing in one tap.** Launch shows recent entries; **+** puts the caret in a new entry dated
   now. No "choose a journal", no template, no save button.
2. **Recent first.** Like Day One, the home screen is a timeline of what you wrote lately, grouped by month,
   with the date as the strongest visual anchor.
3. **Paper, not chrome.** Warm paper background, white "pages", one accent colour. The writing is the
   loudest thing on screen.
4. **Feels native on Apple devices.** System UI font (SF Pro) and Apple's built-in serif (New York, via
   `ui-serif`) cost zero downloads. iOS patterns are used where people expect them: large titles, bottom
   search, action sheets, swipe-in editor.
5. **Calm at night.** Dark mode is warm near-black, not blue-black, with softened accents. It's the mode you
   journal in before bed.

## Screens

| Screen | iPhone | Mac (≥ 860 px wide) |
| --- | --- | --- |
| **Timeline** (home) | Large title + today's date; "On this day" card; month groups of cards; date column (weekday + day number); **search pill + round + button at the bottom, in thumb reach** | Left sidebar (360 px) with search at top and a + in the header |
| **Tabs** | Journal / Ideas segmented control under the title; **+** and search act on the current tab | Same, at the top of the sidebar |
| **Ideas** | Same cards and month groups, but no date column (ideas aren't dated). Meta line: "Edited today · 41 words · 2 earlier versions" | Same in the sidebar |
| **Idea** | Same editor. The date header becomes "IDEA · Started Nov 30 · 2 earlier versions", which opens History | Same |
| **History** | Bottom sheet: Current, then one row per earlier day. Tap a day to read it; **Restore this version** | Centred sheet |
| **Topics** (map) | Opened from the header icon; slides in like an entry. Circles are topics: size = entries, lines = written about together, colour = when (pale earlier, strong recent). | Fills the right pane; the list stays |
| **Topics** (over time) | One row per topic, one column per month/quarter/year, dot size = entries. Most recently active first. | Same |
| **Topic** | Sheet over the lower half; the map slides up so the topic stays visible. Activity bars, "Often written about with" chips, the entries (tap to open; Back returns here), Remove from topics. | Panel at the right of the map |
| **Manage topics** | Sheet from the list icon in the Topics bar (or the "2 custom · 3 excluded · Manage" line under the map). Two groups: Custom topics and Excluded words. Each has a field to add a term and the terms as pills with ×; custom topics show how many entries mention them. | Same sheet, centred |
| **Entry** | Slides in from the right. Back · word count · ⋯ · Done. Kicker weekday, tappable date (opens the native picker), bold serif title, serif body. | Right pane, centred 680 px writing column |
| **Search** | Bottom pill expands; results grouped by month with highlighted matches and a snippet around the hit; **Cancel** replaces + | Sidebar search field (`/` to focus) |
| **Settings** | Bottom sheet: Appearance (theme, colour, serif/sans), Sync (token, server, status), Your data (import/export, erase) | Centred sheet |
| **Confirm** | iOS-style action sheet ("Delete Entry" / Cancel) | Same, centred |

<p>
  <img src="screenshots/phone-new-light.png" width="200" alt="New entry">
  <img src="screenshots/phone-search-light.png" width="200" alt="Search">
  <img src="screenshots/phone-settings-light.png" width="200" alt="Settings">
  <img src="screenshots/phone-delete-confirm-light.png" width="200" alt="Delete confirmation">
</p>

<img src="screenshots/mac-light.png" width="720" alt="Mac, light">
<img src="screenshots/mac-dark.png" width="720" alt="Mac, dark">

<p>
  <img src="screenshots/phone-ideas-light.png" width="200" alt="Ideas tab">
  <img src="screenshots/phone-idea-light.png" width="200" alt="An idea">
  <img src="screenshots/phone-idea-history-light.png" width="200" alt="Idea history">
  <img src="screenshots/phone-idea-version-light.png" width="200" alt="An earlier version">
</p>

<img src="screenshots/mac-ideas-light.png" width="720" alt="Ideas on Mac">

<p>
  <img src="screenshots/phone-topics-light.png" width="200" alt="Topics map">
  <img src="screenshots/phone-topic-light.png" width="200" alt="One topic">
  <img src="screenshots/phone-topics-time-light.png" width="200" alt="Topics over time">
  <img src="screenshots/phone-topics-dark.png" width="200" alt="Topics map, dark">
</p>

<img src="screenshots/mac-topics-light.png" width="720" alt="Topics on Mac, one topic selected">
<img src="screenshots/mac-topics-time-light.png" width="720" alt="Topics over time on Mac">
<p>
  <img src="screenshots/phone-topics-manage-light.png" width="200" alt="Manage topics on iPhone">
</p>
<img src="screenshots/mac-topics-manage-light.png" width="720" alt="Manage topics on Mac">
<img src="screenshots/mac-topics-custom-dark.png" width="720" alt="A custom topic selected, dark">

### Key interactions

| Interaction | Behaviour |
| --- | --- |
| Tap **+** | New entry dated now, title focused, keyboard up, all inside the same tap. |
| Return in the title | Moves to the body; text after the caret moves with it. Backspace at the start of the body joins it back. |
| Type `- ` or `* ` at the start of a line | Becomes a bullet. Return continues the list; Return on an empty bullet, or Backspace at its start, ends it. |
| Tab / Shift+Tab in a bullet | Nests it under the one above / moves it back out. On iPhone, type `- ` at the start of the bullet to nest it and Backspace there to move it out. |
| Type `**words**` / `*words*` | Becomes **bold** / *italic* (also `⌘B` / `⌘I`). Body only; the title stays plain. |
| Tap **+** on the Ideas tab | New idea instead of a journal entry; same one-tap-to-typing behaviour. |
| ⋯ → Move to Ideas / Journal | Converts an entry in place; an idea's history is kept. |
| Tap a topic | Its links and neighbours stay lit, the rest fades; details open. Tap it again, or the empty map, to clear. |
| Remove from topics | The topic leaves the map and goes on the Excluded words list. Undo it in Manage topics. |
| Add a custom topic | Type a word, name or phrase in Manage topics and press Return. It appears on the map, outlined, straight away. |
| Tap an entry in a topic | Opens it in the editor; **Back** (labelled Topics) returns to the same topic. |
| Leave an empty entry | It's discarded. Nothing to cancel. |
| Tap the date | Native date & time picker; the entry moves in the timeline. |
| Tap below the text | Continues writing at the end. |
| Mac keyboard | `N` new entry · `/` search · `Esc` leave the editor · `⌘↩` done |
| Switch apps / lock phone | Saved and synced immediately. |

## Visual system

### Colour

Tokens live at the top of [`web/src/styles.css`](../web/src/styles.css). All text colours pass WCAG AA
(4.5:1) on the surfaces they sit on; checked with `node scripts/contrast.mjs`.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--bg` | `#F5F2EC` paper | `#121110` warm black | app background |
| `--surface` | `#FFFDF9` page | `#1C1B18` | cards, editor |
| `--surface-2` | `#ECE7DF` | `#2A2824` | fills, pressed states, segmented controls |
| `--ink` | `#1E1C19` | `#EDE8E0` | primary text |
| `--ink-2` | `#5F5951` (6.2:1) | `#ABA398` (7.6:1) | previews, secondary text |
| `--ink-3` | `#726A60` (4.6:1) | `#7F786E` | meta: times, word counts |
| `--line` | `#E8E2D8` | `#2E2B27` | hairlines |
| `--accent` | Ink `#2F5BD3` (5.3:1) | `#86A2FF` | weekday labels, +, links, selection |
| `--ribbon` / `--ribbon-soft` | `#8A5A00` on `#FBEFD5` | `#F2B94B` on `#2A2416` | "On this day", memories (echoes the bookmark in the icon) |
| `--mark` | `#FFE39A` | `#5C4A12` | search highlights |
| `--danger` | `#C8372D` | `#FF7A6E` | delete |
| `--topic-early` → `--topic-recent` | pale warm grey → accent | dark grey → accent | Topics: one hue for "when". Lightness runs one way in each theme, so it reads without relying on hue. |

**Journal colour.** Like Day One's journal colours, the accent is a setting. Five swatches, each with a
light and a dark value, all AA on both backgrounds:

| Ink (default) | Terracotta | Sage | Plum | Graphite |
| --- | --- | --- | --- | --- |
| `#2F5BD3` / `#86A2FF` | `#A94D26` / `#F0956B` | `#3D7356` / `#86C4A0` | `#7A4B9A` / `#C3A0E6` | `#3F3B36` / `#D6D0C6` |

### Type

No web fonts are loaded: the system fonts are already on the device, so nothing delays first paint.

| Role | Face | Size / weight |
| --- | --- | --- |
| Large title | SF Pro (`-apple-system`) | 34 / 700, −0.025em (26 on Mac) |
| Entry title (editor) | New York (`ui-serif`) | 26 / 700 |
| Entry body (editor) | New York | 18 / 400, line-height 1.6 |
| Row title | New York | 17 / 600 |
| Row preview | New York | 15 / 400, 2 lines |
| Day number | SF Pro | 26 / 600, tabular figures |
| Labels (weekday, month, kicker) | SF Pro | 11–13 / 650, uppercase, +0.06–0.08em |
| Meta | SF Pro | 12.5–13 / 400 |

A **Serif / Sans** setting switches entry text to SF Pro for people who prefer Apple Notes' look.
Inputs are ≥ 16 px so iOS never zooms when you focus them.

### Shape, space and motion

- Radius 14 px for cards and sheets, full pills for search and buttons.
- 16 px page gutter on iPhone, 12 px in the Mac sidebar; touch targets 40–56 px.
- Editor slides in over 340 ms with the timeline parallaxing 22% (an iOS push). Sheets rise in 300 ms.
  All motion is disabled under `prefers-reduced-motion`.

### Icon

<img src="../web/public/icons/icon-512.png" width="96" alt="App icon">

A paper page with ink lines and a marigold bookmark ribbon on Ink blue. Generated from
[`scripts/icon-art.mjs`](../scripts/icon-art.mjs) (`npm run icons`).

## Iteration log

### v1: first pass

<p>
  <img src="screenshots/iterations/v1-phone-list.png" width="200" alt="v1 timeline">
  <img src="screenshots/iterations/v1-phone-entry.png" width="200" alt="v1 entry">
  <img src="screenshots/iterations/v1-mac.png" width="420" alt="v1 Mac">
</p>

What worked: the date column, month groups, serif entry text against an SF Pro interface, and the bottom
search + **+** in thumb reach. What didn't:

| Problem in v1 | Change in v2 |
| --- | --- |
| Word count floated in the middle of the editor (it sat under a 30vh minimum-height body) | Moved into the editor's top bar, centred and quiet |
| A crossed-out cloud on first launch read as an error | Sync icon only appears once sync is set up; red only when something is wrong |
| Mac had two + buttons (sidebar and editor) | One, in the sidebar header |
| "On this day" in a 9% blue tint looked grey-lavender and muddy on paper | Marigold "ribbon" card, a second accent reserved for memories |
| List previews ran bullets together ("- one - two") | Markdown list markers render as • in previews |
| Pure-white pages felt slightly cold on warm paper | Page surface warmed to `#FFFDF9` |

### v2: exploring colour and header treatment

<img src="screenshots/iterations/v2-exploration-accents-and-headers.png" width="820" alt="Accent and header exploration">

- **Accent colours.** All five work with the paper background and the marigold ribbon. Ink stays the
  default: it's closest to the Day One feel, and blue ink is the most "journal" of the set. The others
  became a Colour setting rather than being discarded.
- **Coloured banner header** (Day One-style). Strong in light mode, but (1) at night the light-periwinkle
  banner glares, and (2) in an iPhone Home Screen app, carrying a colour band under the status bar requires
  the `black-translucent` status-bar style, which forces white status-bar text everywhere, including over the
  white editor. **Decision: paper header.** The colour still lives in the date column, the **+**, and your
  chosen journal colour.

### Fixes found while testing

- **"Done" stealing clicks.** On Mac, clicking ⋯ focused the editor, which revealed **Done** and shifted the
  bar mid-click, so the click missed. Done now appears only while a text field is focused.
- **Parked editor shadow.** The off-screen editor's shadow cast a faint strip down the right edge of the
  timeline. The shadow now only exists while the editor is visible.
- **Native `confirm()`** replaced with an in-app action sheet: it matches iOS, and some embedded viewers
  block native dialogs.

### Topics

- **Where it lives.** A third tab was the first idea, but **+** and search act on the current tab and a
  map is not a kind of entry. It became a header icon that opens a pane in the editor's place, so the
  journal stays one tap away and entries opened from a topic come back to it.
- **Colour for time, not for groups.** Obsidian colours by group; here position already shows which topics
  belong together, so colour is free to answer "when". One hue only: a rainbow would suggest categories.
- **A calm map.** The layout is computed once and drawn still (no bouncing physics), labels never
  overlap, and each topic keeps only its three strongest links.
- **Curating the map.** "Hide this topic" was per device and had no list, so a hidden word could only be
  brought back all at once. It became "Remove from topics" plus one **Manage topics** sheet that shows
  both lists (custom and excluded) and syncs them. Custom topics get an outline instead of a second
  colour, because colour already means "when".
- **First layout pass** pushed topics against the edges of the pane; the pull to the middle is now shaped
  to the screen so the map fills it without touching the sides.

## Next design questions

- **Photos**: one hero image per entry, the way Day One shows it in the timeline (stored in Cloudflare R2,
  free up to 10 GB).
- **Calendar view** and streaks: a month grid showing which days have entries.
- **Multiple journals** with their own colours, which the accent system already supports.
- **Tags**, as `#hashtags` in the text, filterable.
