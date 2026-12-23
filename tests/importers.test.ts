import { describe, expect, it } from 'vitest';
import { cleanDayOneText, ImportError, parseImport, parseImportTopics, repairDayOneTitle, toExport } from '../web/src/lib/importers';
import type { Entry } from '../web/src/types';

describe('Day One import', () => {
  const dayOne = JSON.stringify({
    metadata: { version: '1.0' },
    entries: [
      {
        uuid: 'ABCDEF0123456789ABCDEF0123456789',
        creationDate: '2024-03-01T14:30:00Z',
        modifiedDate: '2024-03-02T10:00:00Z',
        text: 'Spring\\!\n\nWalked 5\\.2 km\\. ![](dayone-moment://XYZ)',
      },
      { uuid: 'EMPTY', creationDate: '2024-03-03T00:00:00Z', text: '   ' },
      { creationDate: 'not a date', text: 'skipped' },
    ],
  });

  it('converts entries and cleans Day One escaping', () => {
    const [e, ...rest] = parseImport(dayOne);
    expect(rest).toHaveLength(0);
    expect(e.id).toBe('dayone-abcdef0123456789abcdef0123456789');
    expect(e.text).toBe('Spring!\n\nWalked 5.2 km. [photo]');
    expect(e.date).toBe(Date.parse('2024-03-01T14:30:00Z'));
    expect(e.updatedAt).toBe(Date.parse('2024-03-02T10:00:00Z'));
    expect(e.dirty).toBe(1);
  });

  it('cleanDayOneText collapses extra blank lines', () => {
    expect(cleanDayOneText('a\n\n\n\nb')).toBe('a\n\nb');
  });

  it('drops the heading marker from the title only', () => {
    expect(cleanDayOneText('# Spring\n\nWalk')).toBe('Spring\n\nWalk');
    expect(cleanDayOneText('### Spring\n\n## Later\nWalk')).toBe('Spring\n\n## Later\nWalk');
    expect(cleanDayOneText('#travel day')).toBe('#travel day');
    expect(cleanDayOneText('\\# 1 fan')).toBe('# 1 fan');
  });

  it('repairs titles from earlier imports without losing edits', () => {
    const at = (text: string, extra: Partial<Entry> = {}): Entry => ({
      id: 'dayone-a', kind: 'journal', text, date: 1, createdAt: 1, updatedAt: 1, deleted: false, dirty: 0, ...extra,
    });
    expect(repairDayOneTitle(at('# Spring\nedited here'), at('Spring\nWalk'))).toBe('Spring\nedited here');
    expect(repairDayOneTitle(at('Spring\nWalk'), at('Spring\nWalk'))).toBeNull();
    expect(repairDayOneTitle(at('# 1 fan'), at('# 1 fan'))).toBeNull();
    expect(repairDayOneTitle(at('', { deleted: true }), at('Spring'))).toBeNull();
    expect(repairDayOneTitle(at('# Mine', { id: 'x' }), at('Mine', { id: 'x' }))).toBeNull();
  });
});

describe('Mind Log export round trip', () => {
  it('re-imports its own export', () => {
    const list: Entry[] = [
      { id: 'a', kind: 'journal', text: 'one', date: 2, createdAt: 2, updatedAt: 3, deleted: false, dirty: 0 },
      { id: 'b', kind: 'journal', text: 'gone', date: 1, createdAt: 1, updatedAt: 4, deleted: true, dirty: 0 },
      {
        id: 'c',
        kind: 'idea',
        text: 'idea now',
        date: 3,
        createdAt: 3,
        history: [{ day: '2026-01-01', text: 'idea then', savedAt: 3 }],
        updatedAt: 9,
        deleted: false,
        dirty: 0,
      },
    ];
    const back = parseImport(JSON.stringify(toExport(list)));
    expect(back).toEqual([
      { ...list[0], history: undefined, dirty: 1 },
      { ...list[2], dirty: 1 },
    ]);
  });
});

it('rejects junk', () => {
  expect(() => parseImport('not json')).toThrow(ImportError);
  expect(() => parseImport('{"foo":1}')).toThrow(ImportError);
});

it('round-trips custom topics and excluded words, and leaves them out when there are none', () => {
  const topics = { excluded: ['really'], custom: ['half marathon'] };
  const json = JSON.stringify(toExport([], 0, topics));
  expect(parseImportTopics(json)).toEqual(topics);
  expect(parseImport(json)).toEqual([]);
  expect('topics' in toExport([], 0)).toBe(false);
  expect(parseImportTopics(JSON.stringify(toExport([], 0)))).toEqual({ excluded: [], custom: [] });
  expect(parseImportTopics('{"entries":[],"topics":{"custom":["x"]}}')).toEqual({ excluded: [], custom: [] }); // not ours
});
