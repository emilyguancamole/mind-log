import type { TopicPrefs } from '../types';

/**
 * The two lists that shape the Topics screen: words to leave out, and topics to always show.
 * Pure helpers; the lists are stored and synced by the store.
 */

export type TopicList = keyof TopicPrefs;

/** Caps keep the synced record small however long the app is used. */
export const MAX_TERMS = 200;
export const MAX_TERM_LENGTH = 40;

export const NO_TOPIC_PREFS: TopicPrefs = { excluded: [], custom: [] };

/** A term as the user means it: no "#", single spaces, not absurdly long. */
export function cleanTerm(raw: string): string {
  return raw.replace(/^[\s#]+/, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TERM_LENGTH).trim();
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const has = (list: readonly string[], term: string) => list.some((t) => same(t, term));

function cleanList(raw: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    const term = typeof item === 'string' ? cleanTerm(item) : '';
    if (term && !has(out, term)) out.push(term);
    if (out.length === MAX_TERMS) break;
  }
  return out;
}

/** Reads the stored JSON; anything unreadable is treated as "no preferences". */
export function parseTopicPrefs(text: string | undefined): TopicPrefs {
  if (!text) return NO_TOPIC_PREFS;
  try {
    const raw = JSON.parse(text) as Partial<Record<TopicList, unknown>> | null;
    const custom = cleanList(raw?.custom);
    // A word cannot be both: leaving it out wins.
    const excluded = cleanList(raw?.excluded);
    return { excluded, custom: custom.filter((t) => !has(excluded, t)) };
  } catch {
    return NO_TOPIC_PREFS;
  }
}

/** Adds a term to one list and takes it off the other. Returns the same object if nothing changes. */
export function withTerm(prefs: TopicPrefs, list: TopicList, raw: string): TopicPrefs {
  const term = cleanTerm(raw);
  if (!term || has(prefs[list], term) || prefs[list].length >= MAX_TERMS) return prefs;
  const other: TopicList = list === 'custom' ? 'excluded' : 'custom';
  return { ...prefs, [list]: [...prefs[list], term], [other]: prefs[other].filter((t) => !same(t, term)) } as TopicPrefs;
}

export function withoutTerm(prefs: TopicPrefs, list: TopicList, term: string): TopicPrefs {
  return has(prefs[list], term) ? { ...prefs, [list]: prefs[list].filter((t) => !same(t, term)) } : prefs;
}

/** Union of two sets of preferences (import adds to what is here). `a` wins where they disagree. */
export function mergeTopicPrefs(a: TopicPrefs, b: TopicPrefs): TopicPrefs {
  let out = a;
  for (const t of b.excluded) if (!has(out.custom, t)) out = withTerm(out, 'excluded', t);
  for (const t of b.custom) if (!has(out.excluded, t)) out = withTerm(out, 'custom', t);
  return out;
}
