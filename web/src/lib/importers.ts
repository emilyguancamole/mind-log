import type { Entry, TopicPrefs } from '../types';
import { NO_TOPIC_PREFS, parseTopicPrefs } from './topic-prefs';
import { uuid } from './uuid';
import { sanitizeHistory } from './versions';

/** Export / import formats. Pure functions so they can be unit tested. */

export interface MindLogExport {
  app: 'mind-log';
  version: 1;
  exportedAt: string;
  entries: Array<Pick<Entry, 'id' | 'kind' | 'text' | 'date' | 'createdAt' | 'updatedAt' | 'history'>>;
  /** Custom topics and excluded words, when there are any. */
  topics?: TopicPrefs;
}

export function toExport(list: Entry[], now = Date.now(), topics: TopicPrefs = NO_TOPIC_PREFS): MindLogExport {
  return {
    app: 'mind-log',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    entries: list
      .filter((e) => !e.deleted)
      .sort((a, b) => a.date - b.date)
      .map(({ id, kind, text, date, createdAt, updatedAt, history }) => ({ id, kind, text, date, createdAt, updatedAt, history })),
    ...(topics.custom.length || topics.excluded.length ? { topics } : {}),
  };
}

export function toMarkdown(list: Entry[], formatDate: (t: number) => string): string {
  return list
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date - b.date)
    .map((e) => `## ${formatDate(e.date)}\n\n${e.text.trim()}\n`)
    .join('\n---\n\n');
}

interface DayOneEntry {
  uuid?: string;
  creationDate?: string;
  modifiedDate?: string;
  text?: string;
}

/** Day One stores a title as a Markdown heading ("# Title"). Here the first line simply is the title. */
export function stripTitleHeading(text: string): string {
  return text.replace(/^\s*#{1,6}[ \t]+/, '');
}

/** Day One escapes Markdown punctuation ("Hello\.") and embeds photos as dayone-moment:// links. */
export function cleanDayOneText(text: string): string {
  // The heading goes first: an escaped "\#" is a literal # the user typed, and must stay.
  return stripTitleHeading(text)
    .replace(/!\[[^\]]*\]\(dayone-moment:\/\/[^)]*\)/g, '[photo]')
    .replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Earlier imports left the "#" on Day One titles. Importing the same file again removes it from the entry
 * already here, keeping any edits made since. Returns the fixed text, or null if there is nothing to fix.
 */
export function repairDayOneTitle(current: Entry, imported: Entry): string | null {
  if (current.deleted || !current.id.startsWith('dayone-')) return null;
  if (stripTitleHeading(imported.text) !== imported.text) return null; // a literal "#" in the original
  const fixed = stripTitleHeading(current.text);
  return fixed === current.text ? null : fixed;
}

export class ImportError extends Error {}

/** Custom topics and excluded words saved in a Mind Log export; empty for anything else. */
export function parseImportTopics(json: string): TopicPrefs {
  try {
    const obj = JSON.parse(json) as { app?: string; topics?: unknown } | null;
    return obj?.app === 'mind-log' && obj.topics ? parseTopicPrefs(JSON.stringify(obj.topics)) : NO_TOPIC_PREFS;
  } catch {
    return NO_TOPIC_PREFS;
  }
}

/** Accepts a Mind Log export or a Day One "Journal.json" (from Day One's JSON export zip). */
export function parseImport(json: string, now = Date.now()): Entry[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new ImportError('That file is not valid JSON.');
  }
  const obj = data as { app?: string; entries?: unknown[]; metadata?: unknown };
  if (!obj || !Array.isArray(obj.entries)) throw new ImportError('No entries found in that file.');

  if (obj.app === 'mind-log') {
    return obj.entries.flatMap((raw) => {
      const e = raw as Partial<Entry>;
      if (typeof e.text !== 'string' || typeof e.date !== 'number') return [];
      return [
        {
          id: typeof e.id === 'string' ? e.id : uuid(),
          kind: e.kind === 'idea' ? ('idea' as const) : ('journal' as const),
          text: e.text,
          date: e.date,
          createdAt: typeof e.createdAt === 'number' ? e.createdAt : e.date,
          history: sanitizeHistory(e.history),
          updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : now,
          deleted: false,
          dirty: 1 as const,
        },
      ];
    });
  }

  // Day One
  return obj.entries.flatMap((raw) => {
    const d = raw as DayOneEntry;
    const created = d.creationDate ? Date.parse(d.creationDate) : NaN;
    if (typeof d.text !== 'string' || !Number.isFinite(created)) return [];
    const text = cleanDayOneText(d.text);
    if (!text) return [];
    const modified = d.modifiedDate ? Date.parse(d.modifiedDate) : NaN;
    return [
      {
        id: d.uuid ? `dayone-${d.uuid.toLowerCase()}` : uuid(),
        kind: 'journal' as const,
        text,
        date: created,
        createdAt: created,
        updatedAt: Number.isFinite(modified) ? modified : now,
        deleted: false,
        dirty: 1 as const,
      },
    ];
  });
}
