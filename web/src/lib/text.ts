/** Pure text helpers — no DOM, so they can be unit tested in Node. */

import { stripInline } from './markdown';

/** Editor model: the first line is the title, everything after the first newline is the body. */
export function splitTitle(text: string): { title: string; body: string } {
  const i = text.indexOf('\n');
  return i === -1 ? { title: text, body: '' } : { title: text.slice(0, i), body: text.slice(i + 1) };
}

export function joinTitle(title: string, body: string): string {
  return body ? `${title}\n${body}` : title;
}

const LEADING_MARKUP = /^[\s#>*\-+]+/;

function clip(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

export interface Summary {
  title: string;
  preview: string;
}

const summaryCache = new WeakMap<object, Summary>();

/** Title = first non-empty line; preview = the rest, whitespace-collapsed. Cached per entry object. */
export function summarize(entry: { text: string }): Summary {
  const hit = summaryCache.get(entry);
  if (hit) return hit;
  const s = summarizeText(entry.text);
  summaryCache.set(entry, s);
  return s;
}

export function summarizeText(text: string): Summary {
  const lines = stripInline(text).split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (i >= lines.length) return { title: '', preview: '' };
  const title = lines[i].replace(LEADING_MARKUP, '').trim();
  const rest = lines
    .slice(i + 1, i + 40)
    .map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '• '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { title: clip(title, 120), preview: clip(rest, 240) };
}

/** Everything after the title line (used for search snippets). */
export function bodyAfterTitle(text: string): string {
  const m = /^\s*[^\n]*\n?/.exec(text);
  return m ? text.slice(m[0].length) : '';
}

export function wordCount(text: string): number {
  const m = text.replace(/^[ \t]*[-*] /gm, '').match(/\S+/g);
  return m ? m.length : 0;
}

/** Lower-cased search terms; every term must match (AND). */
export function searchTerms(q: string): string[] {
  return q.toLowerCase().split(/\s+/).filter(Boolean);
}

export function matches(text: string, terms: string[]): boolean {
  if (!terms.length) return true;
  const t = stripInline(text).toLowerCase();
  return terms.every((term) => t.includes(term));
}

/** A window of text around the first hit, so search results show why they matched. */
export function snippet(text: string, terms: string[], max = 200): string {
  const flat = stripInline(text).replace(/\s+/g, ' ').trim();
  if (!terms.length) return clip(flat, max);
  const lower = flat.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const i = lower.indexOf(term);
    if (i !== -1 && (at === -1 || i < at)) at = i;
  }
  if (at <= 40) return clip(flat, max);
  const start = Math.max(0, flat.lastIndexOf(' ', at - 30) + 1);
  return '…' + clip(flat.slice(start), max);
}

/** Split text into plain and highlighted parts for rendering <mark>s. */
export function highlightParts(text: string, terms: string[]): Array<{ text: string; hit: boolean }> {
  if (!terms.length || !text) return [{ text, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts: Array<{ text: string; hit: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: text.slice(last, i), hit: false });
    parts.push({ text: m[0], hit: true });
    last = i + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}

/** Like `highlightParts`, but only whole words match ("run" does not light up "brunch"). */
export function highlightWords(text: string, words: readonly string[]): Array<{ text: string; hit: boolean }> {
  if (!words.length || !text) return [{ text, hit: false }];
  const escaped = [...words].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const parts: Array<{ text: string; hit: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: text.slice(last, i), hit: false });
    parts.push({ text: m[0], hit: true });
    last = i + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}
