import { computed, signal } from '@preact/signals';
import * as db from './db';
import { uuid } from './lib/uuid';
import type { Entry } from './types';

/** All entries by id, including tombstones. Replaced (never mutated) on every change. */
export const entries = signal<ReadonlyMap<string, Entry>>(new Map());
/** True once IndexedDB has been read (before that, the list renders from the localStorage snapshot). */
export const loaded = signal(false);
export const selectedId = signal<string | null>(null);
export const query = signal('');

/** New entries live only in memory until they get their first character (empty notes are never saved). */
const drafts = new Set<string>();
export const isDraft = (id: string) => drafts.has(id);

/** Visible entries, newest first by entry date. */
export const timeline = computed(() => {
  const list: Entry[] = [];
  for (const e of entries.value.values()) if (!e.deleted) list.push(e);
  return list.sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
});

export const selected = computed(() => {
  const id = selectedId.value;
  return id ? (entries.value.get(id) ?? null) : null;
});

// ---- change notification (sync subscribes; avoids an import cycle) ----
type Listener = () => void;
const localChangeListeners: Listener[] = [];
export function onLocalChange(fn: Listener) {
  localChangeListeners.push(fn);
}
function notifyLocalChange() {
  for (const fn of localChangeListeners) fn();
}

function commit(changed: Entry[], removed: string[] = []) {
  if (!changed.length && !removed.length) return;
  const next = new Map(entries.value);
  for (const e of changed) next.set(e.id, e);
  for (const id of removed) next.delete(id);
  entries.value = next;
  scheduleSnapshot();
}

// ---- instant-launch snapshot ----
// The ~40 most recent entries are mirrored into localStorage, which is synchronous, so the list can paint
// on the very first frame — before IndexedDB has even opened.
const SNAPSHOT_KEY = 'mindlog:snapshot';
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSnapshot() {
  clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(writeSnapshot, 800);
}

export function writeSnapshot() {
  clearTimeout(snapshotTimer);
  if (!loaded.value) return;
  const top = timeline.value.filter((e) => !drafts.has(e.id)).slice(0, 40);
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(top));
  } catch {
    /* quota: the snapshot is only an optimisation */
  }
}

export function bootFromSnapshot() {
  try {
    const snap = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || '[]');
    if (Array.isArray(snap) && snap.length) entries.value = new Map(snap.map((e: Entry) => [e.id, e]));
  } catch {
    /* ignore */
  }
}

export async function loadFromDb() {
  const stored = await db.loadAll();
  const next = new Map<string, Entry>();
  for (const e of stored) next.set(e.id, e);
  // Anything in memory that is newer than disk (snapshot, or edits made in the first few ms) wins and is saved.
  const newer: Entry[] = [];
  for (const e of entries.value.values()) {
    const d = next.get(e.id);
    if (!d || e.updatedAt > d.updatedAt) {
      next.set(e.id, e);
      if (!drafts.has(e.id)) newer.push(e);
    }
  }
  entries.value = next;
  loaded.value = true;
  if (newer.length) await db.putEntries(newer);
  writeSnapshot();
}

// ---- actions ----
function nextClock(prev: number) {
  return Math.max(Date.now(), prev + 1);
}

export function createEntry(date = Date.now()): Entry {
  const now = Date.now();
  const e: Entry = { id: uuid(), text: '', date, createdAt: now, updatedAt: now, deleted: false, dirty: 1 };
  drafts.add(e.id);
  commit([e]);
  return e;
}

export function updateEntry(id: string, patch: Partial<Pick<Entry, 'text' | 'date'>>) {
  const cur = entries.value.get(id);
  if (!cur) return;
  const next: Entry = { ...cur, ...patch, updatedAt: nextClock(cur.updatedAt), dirty: 1 };
  commit([next]);
  if (drafts.has(id)) {
    if (!next.text.trim()) return; // still empty: keep it as an unsaved draft
    drafts.delete(id);
    void requestPersistentStorage();
  }
  void db.putEntries([next]);
  notifyLocalChange();
}

/** Called when the editor leaves an entry: empty entries disappear, like Apple Notes. */
export function finalizeEntry(id: string) {
  const cur = entries.value.get(id);
  if (!cur || cur.deleted || cur.text.trim()) return;
  if (drafts.has(id)) {
    drafts.delete(id);
    commit([], [id]);
  } else {
    deleteEntry(id);
  }
}

export function deleteEntry(id: string) {
  const cur = entries.value.get(id);
  if (!cur) return;
  if (drafts.has(id)) {
    drafts.delete(id);
    commit([], [id]);
    return;
  }
  const tomb: Entry = { ...cur, text: '', deleted: true, updatedAt: nextClock(cur.updatedAt), dirty: 1 };
  commit([tomb]);
  void db.putEntries([tomb]);
  notifyLocalChange();
}

/** Bulk insert from import or demo seed. Last-writer-wins against what is already here. */
export async function importEntries(list: Entry[], { markDirty = true } = {}) {
  const changed: Entry[] = [];
  for (const e of list) {
    const cur = entries.value.get(e.id);
    if (!cur || e.updatedAt > cur.updatedAt) changed.push({ ...e, dirty: markDirty ? 1 : e.dirty });
  }
  commit(changed);
  await db.putEntries(changed);
  writeSnapshot();
  if (changed.length) notifyLocalChange();
  return changed.length;
}

/** Applied by the sync engine; never marks anything dirty. */
export async function applyRemote(changed: Entry[]) {
  if (!changed.length) return;
  commit(changed);
  await db.putEntries(changed);
}

export async function eraseLocalData() {
  await db.clearAll();
  drafts.clear();
  entries.value = new Map();
  selectedId.value = null;
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    /* ignore */
  }
}

let persistAsked = false;
async function requestPersistentStorage() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* best effort */
  }
}
