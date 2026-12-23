# Architecture & coding conventions

The rules this codebase follows. Read this before adding a feature; [02-architecture.md](02-architecture.md)
explains how the pieces work, and [03-design.md](03-design.md) is the UI guideline.

## Layers

Code is layered. A file may import from layers above it in this table, never below.

| Layer | Files | Rules |
| --- | --- | --- |
| **Types** | `web/src/types.ts` | Domain types only. No logic. |
| **Pure logic** | `web/src/lib/*`, `web/src/sync-merge.ts` | No DOM, no storage, no signals, no `Date.now()` defaults that can't be overridden. Everything here is unit tested. |
| **Persistence** | `web/src/db.ts` | The only file that touches IndexedDB. |
| **State** | `web/src/store.ts`, `web/src/settings.ts` | The only place entries are created, changed or deleted. Exposes signals to read and action functions to write. |
| **Sync** | `web/src/sync.ts` | The only file that talks to the server. Listens to the store via `onLocalChange`; the store never imports it. |
| **UI** | `web/src/ui/*` | Reads signals, calls store actions and `ui/actions.ts`. Never calls `db` or `fetch`. |
| **Server** | `worker/` | Stores opaque payloads. Knows nothing about what an entry contains. |

## State

- **One source of truth:** `entries` in `store.ts`, a signal holding an immutable `Map`. Never mutate an
  entry; build a new object and go through the store's `commit`.
- **Derived data is `computed`** (`timeline`, `ideas`, `selected`). Don't cache derived lists in components.
- **Every edit goes through a store action**, which bumps `updatedAt` with `nextClock`, sets `dirty`, writes
  to IndexedDB and notifies sync. Components never do those steps themselves.
- **Navigation lives in `ui/actions.ts`** (`newEntry`, `openEntry`, `closeEditor`, `showSection`). Anything
  that must focus the editor has to do it synchronously inside the tap handler (iOS keyboard rule).
- **Per-device view state** (settings, active tab) goes in `localStorage` and is read synchronously at boot.
  Journal content never goes in `localStorage` except the launch snapshot.

## Changing the data model

- An entry is one record. New capabilities are **optional fields on `Entry`** with a default for old records
  (see `normalize` in `store.ts` and `fromWire` in `sync-merge.ts`). Never require a migration to read old data.
- New fields travel **inside the sync payload**. The server schema and Worker should not need to change for
  a client feature.
- Keep the payload under the server's 1 MB limit. Anything that grows over time (like version history) needs
  a cap enforced in pure code.
- Whole-entry last-writer-wins is the conflict rule. A feature that needs something finer must say so in
  `02-architecture.md`.
- Export and import (`lib/importers.ts`) must round-trip every field you add.
- A setting that must be the same on every device (like the Topics lists) is a **settings record**: an
  entry with `kind: 'config'` and JSON text, read through a computed in `store.ts`. Settings for one
  device only (theme, sync token) stay in `settings.ts`. Any code that walks all entries must skip `config`.

## UI

- Follow `03-design.md`. Colours, radii and fonts come from the CSS tokens at the top of `styles.css`;
  never write a literal colour in a component rule.
- Reuse existing patterns before inventing one: `.card` + `.row` for lists, `.sheet` for overlays,
  `.segmented` for a choice between views, `.menu` for entry actions, `askConfirm` for destructive actions.
- Entry text uses `--font-entry`; interface text uses `--font-ui`. Inputs are at least 16 px.
- Every screen must work at 393 px wide and in the two-pane layout (≥ 860 px), in light and dark.
- Icon-only buttons need an `aria-label`. Touch targets are at least 40 px.
- Keep the bundle small: no new runtime dependency without a clear reason.
- The launch path stays as it is. A screen that is not needed to read or write an entry is loaded with
  `import()` the first time it opens (see `ui/TopicsPane.tsx`), and derives its data only while visible.

## Code style

- TypeScript strict; no `any`. Components are functions; component files are `PascalCase.tsx`, everything
  else `kebab-case.ts`.
- Comments explain why, not what. Put the reason next to anything that looks odd (iOS workarounds especially).
- Empty `catch` blocks are only for storage and clipboard calls that may legitimately be blocked, with a
  comment saying so.

## Before committing

| Change | Required |
| --- | --- |
| Pure logic | Unit test in `tests/` |
| Anything touching sync or the store | `npm run e2e` passes |
| UI | `npm run screenshots`, and look at phone + Mac, light + dark |
| Any | `npm run typecheck` and `npm test` pass; docs updated if behaviour changed |
