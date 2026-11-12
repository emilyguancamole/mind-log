/** One journal entry / note. Stored locally in IndexedDB and synced as an opaque payload. */
export interface Entry {
  id: string;
  /** Full text. The first line is treated as the title (Apple Notes style). */
  text: string;
  /** The moment the entry is "for" — defaults to when it was created, user-editable (Day One style). */
  date: number;
  createdAt: number;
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
  /** JSON of {text, date, createdAt} today; can become ciphertext later (E2E encryption) without server changes. */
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
}
