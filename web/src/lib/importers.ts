import type { Entry } from '../types';
import { uuid } from './uuid';
import { sanitizeHistory } from './versions';

/** Export / import formats. Pure functions so they can be unit tested. */

export interface MindLogExport {
  app: 'mind-log';
  version: 1;
  exportedAt: string;
  entries: Array<Pick<Entry, 'id' | 'kind' | 'text' | 'date' | 'createdAt' | 'updatedAt' | 'history'>>;
}

export function toExport(list: Entry[], now = Date.now()): MindLogExport {
  return {
    app: 'mind-log',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    entries: list
      .filter((e) => !e.deleted)
      .sort((a, b) => a.date - b.date)
      .map(({ id, kind, text, date, createdAt, updatedAt, history }) => ({ id, kind, text, date, createdAt, updatedAt, history })),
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

/** Day One escapes Markdown punctuation ("Hello\.") and embeds photos as dayone-moment:// links. */
export function cleanDayOneText(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\(dayone-moment:\/\/[^)]*\)/g, '[photo]')
    .replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export class ImportError extends Error {}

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
