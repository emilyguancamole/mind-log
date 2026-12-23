/**
 * The small Markdown subset the editor formats: `- ` / `* ` bullets (nested by indenting), **bold** and *italic*.
 * Entries stay plain Markdown text everywhere (storage, sync, export); this only turns it into HTML and back.
 */

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

export interface Line {
  /** 0 = plain line, 1 = bullet, 2 = bullet inside a bullet, … */
  depth: number;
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

/** Nesting is relative, as in Markdown: a bullet indented 2+ spaces further than the one above is its child. */
export function parseLines(text: string): Line[] {
  let indents: number[] = []; // indentation of each open list level
  return text.split('\n').map((raw) => {
    const m = /^([ \t]*)[-*] (.*)$/.exec(raw);
    if (!m) {
      indents = [];
      return { depth: 0, runs: parseInline(raw) };
    }
    const indent = m[1].replace(/\t/g, '    ').length;
    while (indents.length && indents[indents.length - 1] > indent) indents.pop();
    if (!indents.length || indent >= indents[indents.length - 1] + 2) indents.push(indent);
    return { depth: indents.length, runs: parseInline(m[2]) };
  });
}

const bulletPrefix = (depth: number) => (depth ? '  '.repeat(depth - 1) + '- ' : '');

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
  return lines.map((l) => bulletPrefix(l.depth) + inlineToMarkdown(l.runs)).join('\n');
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

/**
 * One <div> per line, bullets as <ul><li>, nested lists as a <ul> directly inside the <ul>: the same shape
 * browsers produce while editing. Text is escaped.
 */
export function markdownToHtml(text: string): string {
  let html = '';
  let open = 0;
  const nestTo = (depth: number) => {
    html += depth > open ? '<ul>'.repeat(depth - open) : '</ul>'.repeat(open - depth);
    open = depth;
  };
  for (const { depth, runs } of parseLines(text)) {
    nestTo(depth);
    const tag = depth ? 'li' : 'div';
    html += `<${tag}>${inlineToHtml(runs) || '<br>'}</${tag}>`;
  }
  nestTo(0);
  return html;
}

/** The text as it reads on screen, without ** and * (for previews and search). Bullets keep their "- ". */
export function stripInline(text: string): string {
  if (!text.includes('*')) return text;
  return parseLines(text)
    .map((l) => bulletPrefix(l.depth) + l.runs.map((r) => r.text).join(''))
    .join('\n');
}
