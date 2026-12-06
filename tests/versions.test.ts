import { describe, expect, it } from 'vitest';
import { dayKey } from '../web/src/lib/dates';
import {
  MAX_HISTORY_CHARS,
  MAX_VERSIONS,
  mergeHistory,
  recordVersion,
  sanitizeHistory,
  upsertVersion,
} from '../web/src/lib/versions';
import { fromWire, toWire } from '../web/src/sync-merge';
import type { Entry, Version } from '../web/src/types';

const at = (day: number, hour = 12) => new Date(2026, 0, day, hour).getTime();
const v = (day: number, text: string): Version => ({ day: dayKey(at(day)), text, savedAt: at(day) });

describe('recordVersion (one version per day)', () => {
  it('does nothing for edits on the same day', () => {
    expect(recordVersion(undefined, 'draft', at(1, 9), at(1, 22))).toBeUndefined();
  });
  it('saves the previous text the first time the idea is edited on a later day', () => {
    expect(recordVersion(undefined, 'monday text', at(1), at(2))).toEqual([v(1, 'monday text')]);
  });
  it('files the version under the day the text was last edited, not the day before today', () => {
    const h = recordVersion([v(1, 'a')], 'b', at(3), at(9));
    expect(h?.map((x) => x.day)).toEqual([dayKey(at(1)), dayKey(at(3))]);
  });
  it('skips empty text and text identical to the latest version', () => {
    expect(recordVersion(undefined, '  ', at(1), at(2))).toBeUndefined();
    const h = [v(1, 'same')];
    expect(recordVersion(h, 'same', at(2), at(3))).toBe(h);
  });
});

describe('upsertVersion', () => {
  it('replaces the version for the same day and keeps days in order', () => {
    const h = upsertVersion([v(3, 'c'), v(1, 'a')], v(3, 'c2'));
    expect(h.map((x) => x.text)).toEqual(['a', 'c2']);
  });
  it('caps the number of versions, dropping the oldest', () => {
    let h: Version[] = [];
    for (let d = 1; d <= MAX_VERSIONS + 5; d++) h = upsertVersion(h, v(d, `t${d}`));
    expect(h).toHaveLength(MAX_VERSIONS);
    expect(h[0].text).toBe('t6');
  });
  it('caps total size so the sync payload stays under the server limit', () => {
    const big = 'x'.repeat(MAX_HISTORY_CHARS / 2);
    const h = upsertVersion(upsertVersion([v(1, big), v(2, big)], v(3, big)), v(4, 'small'));
    expect(h.reduce((n, x) => n + x.text.length, 0)).toBeLessThanOrEqual(MAX_HISTORY_CHARS);
    expect(h[h.length - 1].text).toBe('small');
  });
});

describe('mergeHistory', () => {
  it('unions days and prefers the later save for the same day', () => {
    const later: Version = { ...v(2, 'b-late'), savedAt: at(2, 23) };
    expect(mergeHistory([v(1, 'a'), v(2, 'b')], [later, v(3, 'c')])?.map((x) => x.text)).toEqual(['a', 'b-late', 'c']);
  });
  it('handles missing sides', () => {
    const h = [v(1, 'a')];
    expect(mergeHistory(undefined, h)).toBe(h);
    expect(mergeHistory(h, undefined)).toBe(h);
  });
});

it('sanitizeHistory drops malformed versions', () => {
  expect(sanitizeHistory([v(1, 'ok'), { day: 1 }, null])).toEqual([v(1, 'ok')]);
  expect(sanitizeHistory('nope')).toBeUndefined();
});

describe('ideas over the wire', () => {
  const idea: Entry = {
    id: 'i1',
    kind: 'idea',
    text: 'now',
    date: at(1),
    createdAt: at(1),
    history: [v(1, 'then')],
    updatedAt: at(2),
    deleted: false,
    dirty: 0,
  };
  it('round-trips kind and history', () => {
    expect(fromWire(toWire(idea))).toEqual(idea);
  });
  it('leaves journal payloads exactly as they were before ideas existed', () => {
    const journal: Entry = { ...idea, kind: 'journal', history: undefined };
    expect(JSON.parse(toWire(journal).payload)).toEqual({ text: 'now', date: at(1), createdAt: at(1) });
  });
  it('reads an old payload with no kind as a journal entry', () => {
    const w = { id: 'old', updatedAt: 5, deleted: false, payload: JSON.stringify({ text: 't', date: 1, createdAt: 1 }) };
    expect(fromWire(w)).toMatchObject({ kind: 'journal', history: undefined });
  });
});
