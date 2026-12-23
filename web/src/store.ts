import { computed, signal } from '@preact/signals';
import * as db from './db';
import { repairDayOneTitle } from './lib/importers';
import { uuid } from './lib/uuid';
import { parseTopicPrefs } from './lib/topic-prefs';
import { mergeHistory, recordVersion, upsertVersion } from './lib/versions';
import { dayKey } from './lib/dates';
import type { Entry, EntryKind, TopicPrefs } from './types';

/** All entries by id, including tombstones. Replaced (never mutated) on every change. */
export const entries = signal<ReadonlyMap<string, Entry>>(new Map());
/** True once IndexedDB has been read (before that, the list renders from the localStorage snapshot). */
export const loaded = signal(false);
export const selectedId = signal<string | null>(null);
export const query = signal('');

/** Which tab the list shows. Remembered per device. */
const SECTION_KEY = 'mindlog:section';
function readSection(): EntryKind {
  try {
    return localStorage.getItem(SECTION_KEY) === 'idea' ? 'idea' : 'journal';
  } catch {
    return 'journal'; // storage blocked
  }
}
export const section = signal<EntryKind>(readSection());
export function setSection(kind: EntryKind) {
  section.value = kind;
  try {
    localStorage.setItem(SECTION_KEY, kind);
  } catch {
    /* storage blocked: the tab just won't be remembered */
  }
}

/** Records written before ideas existed have no `kind`. */
function normalize(e: Entry): Entry {
  return e.kind ? e : { ...e, kind: 'journal' };
}

/** New entries live only in memory until they get their first character (empty notes are never saved). */
const drafts = new Set<string>();
export const isDraft = (id: string) => drafts.has(id);

/** Journal entries, newest first by entry date. */
export const timeline = computed(() => {
  const list: Entry[] = [];
  for (const e of entries.value.values()) if (!e.deleted && e.kind === 'journal') list.push(e);
  return list.sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
});

/** Ideas, most recently edited first. */
export const ideas = computed(() => {
  const list: Entry[] = [];
  for (const e of entries.value.values()) if (!e.deleted && e.kind === 'idea') list.push(e);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
});

/** Topic preferences live in one settings record, so they sync like an entry. */
const TOPIC_PREFS_ID = 'config-topics';
let parsedPrefs: { from: Entry | undefined; prefs: TopicPrefs } | undefined;
/** Words left out of Topics and topics always shown. The same object until the record changes. */
export const topicPrefs = computed<TopicPrefs>(() => {
  const record = entries.value.get(TOPIC_PREFS_ID);
  if (!parsedPrefs || parsedPrefs.from !== record) parsedPrefs = { from: record, prefs: parseTopicPrefs(record && !record.deleted ? record.text : undefined) };
  return parsedPrefs.prefs;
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
// The most recent entries of each tab are mirrored into localStorage, which is synchronous, so the list can
// paint on the very first frame — before IndexedDB has even opened. Version history is left out to keep the
// snapshot small; loadFromDb puts it back.
const SNAPSHOT_KEY = 'mindlog:snapshot';
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSnapshot() {
  clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(writeSnapshot, 800);
}

export function writeSnapshot() {
  clearTimeout(snapshotTimer);
  if (!loaded.value) return;
  const saved = (e: Entry) => !drafts.has(e.id);
  const top = [...timeline.value.filter(saved).slice(0, 40), ...ideas.value.filter(saved).slice(0, 20)].map(
    (e) => (e.history ? { ...e, history: undefined } : e),
  );
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(top));
  } catch {
    /* quota: the snapshot is only an optimisation */
  }
}

export function bootFromSnapshot() {
  try {
    const snap = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || '[]');
    if (Array.isArray(snap) && snap.length) entries.value = new Map(snap.map((e: Entry) => [e.id, normalize(e)]));
  } catch {
    /* ignore */
  }
}

export async function loadFromDb() {
  const stored = await db.loadAll();
  const next = new Map<string, Entry>();
  for (const e of stored) next.set(e.id, normalize(e));
  // Anything in memory that is newer than disk (snapshot, or edits made in the first few ms) wins and is saved.
  // The snapshot carries no version history, so keep what disk has.
  const newer: Entry[] = [];
  for (const mem of entries.value.values()) {
    const d = next.get(mem.id);
    if (!d || mem.updatedAt > d.updatedAt) {
      const e = d?.history ? { ...mem, history: mergeHistory(d.history, mem.history) } : mem;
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

export function createEntry(kind: EntryKind = 'journal'): Entry {
  const now = Date.now();
  const e: Entry = { id: uuid(), kind, text: '', date: now, createdAt: now, updatedAt: now, deleted: false, dirty: 1 };
  drafts.add(e.id);
  commit([e]);
  return e;
}

export function updateEntry(id: string, patch: Partial<Pick<Entry, 'text' | 'date' | 'kind'>>) {
  const cur = entries.value.get(id);
  if (!cur) return;
  const updatedAt = nextClock(cur.updatedAt);
  const next: Entry = { ...cur, ...patch, updatedAt, dirty: 1 };
  // Ideas keep one version per day: the first edit on a new day saves the text from the day before.
  if (cur.kind === 'idea' && patch.text !== undefined && patch.text !== cur.text) {
    next.history = recordVersion(cur.history, cur.text, cur.updatedAt, updatedAt);
  }
  commit([next]);
  if (drafts.has(id)) {
    if (!next.text.trim()) return; // still empty: keep it as an unsaved draft
    drafts.delete(id);
    void requestPersistentStorage();
  }
  void db.putEntries([next]);
  notifyLocalChange();
}

/** Bring back an earlier day's text. The current text is kept as a version first, so nothing is lost. */
export function restoreVersion(id: string, day: string) {
  const cur = entries.value.get(id);
  const version = cur?.history?.find((v) => v.day === day);
  if (!cur || !version || version.text === cur.text) return;
  const updatedAt = nextClock(cur.updatedAt);
  const history = cur.text.trim()
    ? upsertVersion(cur.history, { day: dayKey(cur.updatedAt), text: cur.text, savedAt: cur.updatedAt })
    : cur.history;
  const next: Entry = { ...cur, text: version.text, history, updatedAt, dirty: 1 };
  commit([next]);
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
  const tomb: Entry = { ...cur, text: '', history: undefined, deleted: true, updatedAt: nextClock(cur.updatedAt), dirty: 1 };
  commit([tomb]);
  void db.putEntries([tomb]);
  notifyLocalChange();
}

export function setTopicPrefs(prefs: TopicPrefs) {
  if (prefs === topicPrefs.value) return;
  const cur = entries.value.get(TOPIC_PREFS_ID);
  const now = nextClock(cur?.updatedAt ?? 0);
  const next: Entry = { id: TOPIC_PREFS_ID, kind: 'config', text: JSON.stringify(prefs), date: now, createdAt: cur?.createdAt ?? now, updatedAt: now, deleted: false, dirty: 1 };
  commit([next]);
  void db.putEntries([next]);
  notifyLocalChange();
}

/** Bulk insert from import or demo seed. Last-writer-wins against what is already here. */
export async function importEntries(list: Entry[], { markDirty = true } = {}) {
  const changed: Entry[] = [];
  for (const e of list) {
    const cur = entries.value.get(e.id);
    if (!cur || e.updatedAt > cur.updatedAt) {
      changed.push({ ...e, dirty: markDirty ? 1 : e.dirty });
      continue;
    }
    const text = repairDayOneTitle(cur, e);
    if (text !== null) changed.push({ ...cur, text, updatedAt: nextClock(cur.updatedAt), dirty: 1 });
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
