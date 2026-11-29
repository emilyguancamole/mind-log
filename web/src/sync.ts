import { signal } from '@preact/signals';
import * as db from './db';
import { settings } from './settings';
import { applyRemote, entries, isDraft, loaded, onLocalChange } from './store';
import { mergeRemote, toWire } from './sync-merge';
import type { SyncResponse } from './types';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'unauthorized';

export const syncStatus = signal<SyncStatus>('off');
export const lastSyncedAt = signal<number | null>(null);
export const syncError = signal<string>('');

export const DEMO = import.meta.env.VITE_DEMO === '1';

const POLL_MS = 20_000;
const AFTER_EDIT_MS = 1_500;
const PUSH_BATCH = 200; // the server rejects more than 500 changes per request

export function syncEnabled(): boolean {
  return !DEMO && !!settings.value.syncToken;
}

function endpoint(): string {
  const base = settings.value.syncUrl.trim().replace(/\/+$/, '');
  return `${base}/api/sync`;
}

let inflight: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Debounced sync request. */
export function requestSync(delay = 0) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

export function syncNow(opts: { keepalive?: boolean } = {}): Promise<void> {
  if (!syncEnabled() || !loaded.value) {
    if (!syncEnabled()) syncStatus.value = 'off';
    return Promise.resolve();
  }
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = run(opts).finally(() => {
    inflight = null;
    if (again) {
      again = false;
      requestSync(0);
    }
  });
  return inflight;
}

async function run({ keepalive = false }: { keepalive?: boolean }) {
  syncStatus.value = 'syncing';
  try {
    let cursor = (await db.getMeta<number>('cursor')) ?? 0;
    let first = true;
    let more = true;
    while (true) {
      // Pushed entries come back clean via applyRemote, so each round picks up the next batch.
      const dirty = [...entries.value.values()].filter((e) => e.dirty && !isDraft(e.id)).slice(0, PUSH_BATCH);
      if (!more && !dirty.length) break;
      const pushed = new Map(dirty.map((e) => [e.id, e.updatedAt]));
      const res = await fetch(endpoint(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${settings.value.syncToken}` },
        body: JSON.stringify({ cursor, changes: dirty.map(toWire) }),
        keepalive: keepalive && first,
      });
      if (res.status === 401) {
        syncStatus.value = 'unauthorized';
        syncError.value = 'The sync token was rejected.';
        return;
      }
      if (!res.ok) throw new Error(`Server responded ${res.status}`);
      const data = (await res.json()) as SyncResponse;
      await applyRemote(mergeRemote(entries.value, data.changes, pushed));
      cursor = data.cursor;
      await db.setMeta('cursor', cursor);
      more = data.more;
      first = false;
    }
    syncStatus.value = 'idle';
    syncError.value = '';
    lastSyncedAt.value = Date.now();
  } catch (err) {
    syncStatus.value = navigator.onLine === false ? 'offline' : 'error';
    syncError.value = err instanceof Error ? err.message : String(err);
  }
}

/** Forget the server cursor so the next sync re-downloads everything (after changing servers). */
export async function resetSyncCursor() {
  await db.setMeta('cursor', 0);
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  onLocalChange(() => requestSync(AFTER_EDIT_MS));
  // Sync whenever the app comes to the foreground — this is what makes "switch devices, it's there" feel instant.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync(0);
  });
  window.addEventListener('online', () => requestSync(0));
  window.addEventListener('focus', () => requestSync(0));
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, POLL_MS);
  requestSync(0);
}
