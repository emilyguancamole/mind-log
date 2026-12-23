import { sanitizeHistory } from './lib/versions';
import type { Entry, EntryKind, Version, WireEntry } from './types';

/** Pure sync logic (no DOM, no network) so it can be unit tested. */

interface Payload {
  text: string;
  date: number;
  createdAt: number;
  /** Omitted for journal entries, so their payloads are unchanged from before ideas existed. */
  kind?: EntryKind;
  history?: readonly Version[];
}

/**
 * A settings record. It deliberately has no `text` or `date`: app versions from before settings synced
 * reject such a payload, so they skip the record instead of showing it as a journal entry.
 */
interface ConfigPayload {
  kind: 'config';
  config: string;
}

export function toWire(e: Entry): WireEntry {
  if (e.kind === 'config') {
    const config: ConfigPayload = { kind: 'config', config: e.text };
    return { id: e.id, updatedAt: e.updatedAt, deleted: e.deleted, payload: e.deleted ? '' : JSON.stringify(config) };
  }
  const body: Payload = { text: e.text, date: e.date, createdAt: e.createdAt };
  if (e.kind === 'idea') body.kind = 'idea';
  if (e.history?.length) body.history = e.history;
  const payload = e.deleted ? '' : JSON.stringify(body);
  return { id: e.id, updatedAt: e.updatedAt, deleted: e.deleted, payload };
}

export function fromWire(w: WireEntry): Entry | null {
  if (w.deleted) {
    return { id: w.id, kind: 'journal', text: '', date: w.updatedAt, createdAt: w.updatedAt, updatedAt: w.updatedAt, deleted: true, dirty: 0 };
  }
  try {
    const p = JSON.parse(w.payload) as Payload | ConfigPayload;
    if (p.kind === 'config') {
      if (typeof p.config !== 'string') return null;
      return { id: w.id, kind: 'config', text: p.config, date: w.updatedAt, createdAt: w.updatedAt, updatedAt: w.updatedAt, deleted: false, dirty: 0 };
    }
    if (typeof p.text !== 'string' || typeof p.date !== 'number') return null;
    return {
      id: w.id,
      kind: p.kind === 'idea' ? 'idea' : 'journal',
      text: p.text,
      date: p.date,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : p.date,
      history: sanitizeHistory(p.history),
      updatedAt: w.updatedAt,
      deleted: false,
      dirty: 0,
    };
  } catch {
    return null;
  }
}

/**
 * Merge a page of server changes into local state, last-writer-wins on `updatedAt`.
 * `pushed` maps id -> updatedAt for the local changes sent in this round; those are marked clean
 * unless they were edited again while the request was in flight.
 * Returns only the entries that changed, so the caller can persist just those.
 */
export function mergeRemote(
  local: ReadonlyMap<string, Entry>,
  incoming: WireEntry[],
  pushed: ReadonlyMap<string, number>,
): Entry[] {
  const out = new Map<string, Entry>();
  const current = (id: string) => out.get(id) ?? local.get(id);

  for (const w of incoming) {
    const cur = current(w.id);
    if (!cur || w.updatedAt > cur.updatedAt) {
      const e = fromWire(w);
      if (e) out.set(e.id, e);
    } else if (w.updatedAt === cur.updatedAt && cur.dirty) {
      out.set(cur.id, { ...cur, dirty: 0 });
    }
    // else: local is newer; it stays dirty and goes up next round.
  }

  for (const [id, ts] of pushed) {
    const cur = current(id);
    if (cur && cur.dirty && cur.updatedAt === ts) out.set(id, { ...cur, dirty: 0 });
  }

  return [...out.values()];
}
