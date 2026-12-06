import type { Version } from '../types';
import { dayKey } from './dates';

/**
 * Per-day version history for ideas. Pure functions.
 *
 * Rule: `history` holds, for each earlier day the idea was edited, the text as it stood when that day's
 * editing ended. A version is recorded lazily — the first time the idea is edited on a later day, the text
 * from before that edit is saved under the day it was last touched. So there is at most one version per
 * day, and typing all afternoon never creates more than one.
 */

/** Caps keep an entry's sync payload well under the server's 1 MB limit. Oldest versions go first. */
export const MAX_VERSIONS = 60;
export const MAX_HISTORY_CHARS = 300_000;

function prune(history: Version[]): Version[] {
  let out = history.length > MAX_VERSIONS ? history.slice(-MAX_VERSIONS) : history;
  let chars = out.reduce((n, v) => n + v.text.length, 0);
  while (out.length > 1 && chars > MAX_HISTORY_CHARS) {
    chars -= out[0].text.length;
    out = out.slice(1);
  }
  return out;
}

/** Insert a version, replacing any existing one for the same day. Result is sorted oldest → newest. */
export function upsertVersion(history: readonly Version[] | undefined, v: Version): Version[] {
  const rest = (history ?? []).filter((h) => h.day !== v.day);
  return prune([...rest, v].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)));
}

/**
 * Called just before an idea's text changes. If the previous text was last edited on an earlier day,
 * returns history with that text recorded; otherwise returns `history` unchanged.
 */
export function recordVersion(
  history: readonly Version[] | undefined,
  prevText: string,
  prevUpdatedAt: number,
  now: number,
): readonly Version[] | undefined {
  const day = dayKey(prevUpdatedAt);
  if (day === dayKey(now) || !prevText.trim()) return history;
  const last = history?.[history.length - 1];
  if (last && last.text === prevText) return history;
  return upsertVersion(history, { day, text: prevText, savedAt: prevUpdatedAt });
}

/** Union of two histories; for the same day the later save wins. */
export function mergeHistory(
  a: readonly Version[] | undefined,
  b: readonly Version[] | undefined,
): readonly Version[] | undefined {
  if (!a?.length) return b;
  if (!b?.length) return a;
  let out: Version[] = [...a];
  for (const v of b) {
    const cur = out.find((h) => h.day === v.day);
    if (!cur || v.savedAt >= cur.savedAt) out = upsertVersion(out, v);
  }
  return out;
}

/** Drops anything that isn't a well-formed version (data from the network or an import file). */
export function sanitizeHistory(raw: unknown): Version[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ok = raw.filter(
    (v): v is Version =>
      !!v && typeof v.day === 'string' && typeof v.text === 'string' && typeof v.savedAt === 'number',
  );
  return ok.length ? ok : undefined;
}
