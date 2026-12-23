import { describe, expect, it } from 'vitest';
import { cleanTerm, MAX_TERMS, mergeTopicPrefs, NO_TOPIC_PREFS, parseTopicPrefs, withoutTerm, withTerm } from '../web/src/lib/topic-prefs';
import { fromWire, toWire } from '../web/src/sync-merge';
import type { Entry } from '../web/src/types';

describe('topic preferences', () => {
  it('cleans a typed term', () => {
    expect(cleanTerm('  #Half   marathon ')).toBe('Half marathon');
    expect(cleanTerm('   ')).toBe('');
    expect(cleanTerm('x'.repeat(60))).toHaveLength(40);
  });

  it('adds a term once, whatever its case, and moves it between lists', () => {
    let p = withTerm(NO_TOPIC_PREFS, 'custom', 'Therapy');
    expect(withTerm(p, 'custom', 'therapy')).toBe(p);
    expect(withTerm(p, 'custom', '  ')).toBe(p);
    p = withTerm(p, 'excluded', 'THERAPY');
    expect(p).toEqual({ excluded: ['THERAPY'], custom: [] });
    p = withTerm(p, 'custom', 'therapy');
    expect(p).toEqual({ excluded: [], custom: ['therapy'] });
  });

  it('removes a term, and returns the same object when there is nothing to remove', () => {
    const p = withTerm(NO_TOPIC_PREFS, 'excluded', 'really');
    expect(withoutTerm(p, 'excluded', 'Really')).toEqual(NO_TOPIC_PREFS);
    expect(withoutTerm(p, 'custom', 'really')).toBe(p);
  });

  it('caps each list', () => {
    let p = NO_TOPIC_PREFS;
    for (let i = 0; i < MAX_TERMS + 5; i++) p = withTerm(p, 'excluded', `word${i}`);
    expect(p.excluded).toHaveLength(MAX_TERMS);
  });

  it('parses stored JSON defensively', () => {
    expect(parseTopicPrefs(undefined)).toEqual(NO_TOPIC_PREFS);
    expect(parseTopicPrefs('not json')).toEqual(NO_TOPIC_PREFS);
    expect(parseTopicPrefs('null')).toEqual(NO_TOPIC_PREFS);
    expect(parseTopicPrefs(JSON.stringify({ excluded: ['a', 'A', 3, ' '], custom: ['a', '#b'] }))).toEqual({ excluded: ['a'], custom: ['b'] });
  });

  it('merges two sets, keeping the first where they disagree', () => {
    const a = { excluded: ['really'], custom: ['therapy'] };
    const b = { excluded: ['therapy', 'stuff'], custom: ['really', 'Lisbon'] };
    expect(mergeTopicPrefs(a, b)).toEqual({ excluded: ['really', 'stuff'], custom: ['therapy', 'Lisbon'] });
  });

  it('round-trips through sync as a config record that older app versions ignore', () => {
    const record: Entry = { id: 'config-topics', kind: 'config', text: '{"excluded":["a"],"custom":[]}', date: 5, createdAt: 5, updatedAt: 5, deleted: false, dirty: 1 };
    const wire = toWire(record);
    expect(fromWire(wire)).toEqual({ ...record, dirty: 0 });
    // Older versions require `text` and `date` in the payload and drop anything without them.
    const payload = JSON.parse(wire.payload);
    expect(payload.text).toBeUndefined();
    expect(payload.date).toBeUndefined();
  });
});
