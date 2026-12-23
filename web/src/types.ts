/** `journal` entries belong to a date; `idea` entries are long-lived notes with per-day version history. */
export type EntryKind = 'journal' | 'idea';

/** An idea's text as it stood at the end of one day's editing. */
export interface Version {
  /** Local calendar day, `YYYY-MM-DD`. At most one version per day. */
  day: string;
  text: string;
  /** When that text was last edited. */
  savedAt: number;
}

/** Which words the Topics screen leaves out, and which topics it always shows. */
export interface TopicPrefs {
  excluded: string[];
  custom: string[];
}

/**
 * One journal entry or idea. Stored locally in IndexedDB and synced as an opaque payload.
 * `kind: 'config'` is not an entry: it is a small settings record (its `text` is JSON) that rides the same
 * storage and sync so it reaches every device. It never appears in a list.
 */
export interface Entry {
  id: string;
  kind: EntryKind | 'config';
  /** Full text. The first line is treated as the title (Apple Notes style). */
  text: string;
  /** The moment the entry is "for" — defaults to when it was created, user-editable (Day One style). */
  date: number;
  createdAt: number;
  /** Ideas only: earlier days' versions, oldest first. See lib/versions.ts. */
  history?: readonly Version[];
  /** Last-writer-wins clock (ms). Always increases on local edits, even if the device clock is behind. */
  updatedAt: number;
  /** Tombstone: deleted entries keep their id so the deletion can sync. */
  deleted: boolean;
  /** 1 = changed locally and not yet confirmed by the sync server. */
  dirty: 0 | 1;
}

/** What travels over the network. The server never looks inside `payload`. */
export interface WireEntry {
  id: string;
  updatedAt: number;
  deleted: boolean;
  /** JSON of {text, date, createdAt, kind?, history?} (or {kind: 'config', config}) today; can become ciphertext later (E2E encryption) without server changes. */
  payload: string;
}

export interface SyncRequest {
  cursor: number;
  changes: WireEntry[];
}

export interface SyncResponse {
  cursor: number;
  changes: WireEntry[];
  more: boolean;
}

export type Theme = 'system' | 'light' | 'dark';
export type EntryFont = 'serif' | 'sans';
export type Accent = 'ink' | 'terracotta' | 'sage' | 'plum' | 'graphite';

export interface Settings {
  theme: Theme;
  font: EntryFont;
  accent: Accent;
  /** Empty = same origin as the app (the normal Cloudflare deployment). */
  syncUrl: string;
  syncToken: string;
  /** Legacy: topics hidden on this device before exclusions synced. Moved into TopicPrefs on first use. */
  hiddenTopics?: string[];
}
