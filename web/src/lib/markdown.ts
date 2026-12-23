/**
 * The small Markdown subset the editor formats: `- ` / `* ` bullets, **bold** and *italic*.
 * Entries stay plain Markdown text everywhere (storage, sync, export); this only turns it into HTML and back.
 */

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

export interface Line {
  bullet: boolean;
  runs: Run[];
}

// Bold first, so ***x*** reads as italic inside bold. Italic may contain a whole **bold** part.
const INLINE = /\*\*(\S(?:.*?\S)?)\*\*(?!\*)|\*(?!\s)((?:\*\*[^*]+\*\*|[^*])+?)\*(?!\*)/g;

export function parseInline(text: string, bold = false, italic = false): Run[] {
  if (!/[^*\s]/.test(text)) return text ? [{ text, bold, italic }] : []; // "***" dividers stay as typed
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m[2] && /\s$/.test(m[2])) continue; // "2 *3 * 4" is not italic
    if (m.index > last) runs.push({ text: text.slice(last, m.index), bold, italic });
    runs.push(...(m[1] ? parseInline(m[1], true, italic) : parseInline(m[2], bold, true)));
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold, italic });
  return runs;
}

export function parseLine(line: string): Line {
  const bullet = /^[-*] /.test(line);
  return { bullet, runs: parseInline(bullet ? line.slice(2) : line) };
}

/** Markers must touch the words they format, so spaces at the edges move outside. */
function wrap(marker: string, s: string): string {
  const core = s.trim();
  if (!core) return s;
  const at = s.indexOf(core);
  return s.slice(0, at) + marker + core + marker + s.slice(at + core.length);
}

// ponytail: bold and italic that partly overlap (**a*b****c*) or touch mid-word can't be told apart in Markdown,
// so they come back with visible asterisks. Needs an escape syntax if that ever matters.
export function inlineToMarkdown(runs: Run[]): string {
  let out = '';
  for (let i = 0; i < runs.length; ) {
    const extent = (key: 'bold' | 'italic') => {
      let j = i;
      while (j < runs.length && runs[j][key]) j++;
      return j;
    };
    const b = extent('bold');
    const it = extent('italic');
    if (b === i && it === i) {
      out += runs[i++].text;
      continue;
    }
    const key = b >= it ? 'bold' : 'italic';
    const end = Math.max(b, it);
    out += wrap(key === 'bold' ? '**' : '*', inlineToMarkdown(runs.slice(i, end).map((r) => ({ ...r, [key]: false }))));
    i = end;
  }
  return out;
}

export function linesToMarkdown(lines: Line[]): string {
  return lines.map((l) => (l.bullet ? '- ' : '') + inlineToMarkdown(l.runs)).join('\n');
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function inlineToHtml(runs: Run[]): string {
  return runs
    .map((r) => {
      let html = escapeHtml(r.text);
      if (r.italic) html = `<i>${html}</i>`;
      return r.bold ? `<b>${html}</b>` : html;
    })
    .join('');
}

/** One <div> per line, bullets as <ul><li>: the same shape browsers produce while editing. Text is escaped. */
export function markdownToHtml(text: string): string {
  return text
    .split('\n')
    .map((raw) => {
      const { bullet, runs } = parseLine(raw);
      const html = inlineToHtml(runs) || '<br>';
      return bullet ? `<ul><li>${html}</li></ul>` : `<div>${html}</div>`;
    })
    .join('')
    .replaceAll('</ul><ul>', '');
}

/** The text as it reads on screen, without ** and * (for previews and search). Bullets keep their "- ". */
export function stripInline(text: string): string {
  if (!text.includes('*')) return text;
  return text
    .split('\n')
    .map((raw) => {
      const { bullet, runs } = parseLine(raw);
      return (bullet ? '- ' : '') + runs.map((r) => r.text).join('');
    })
    .join('\n');
}
