import { inlineToHtml, linesToMarkdown, markdownToHtml, parseLines, type Line } from '../lib/markdown';

/**
 * The entry body is a contenteditable that shows formatting but reads and writes Markdown text.
 * Edits go through execCommand: it is deprecated on paper, but it is the only way to change the content that
 * keeps the browser's own undo, and every browser supports it.
 */

const BLOCK = /^(DIV|P|UL|OL|LI|BLOCKQUOTE|H[1-6])$/;

/** Read the DOM back as Markdown. Tolerates whatever structure the browser left behind while editing. */
export function getMarkdown(root: Node): string {
  const lines: Line[] = [];
  let line: Line | null = null;
  let depth = 0; // of the bullet whose first line comes next
  const open = () => {
    if (!line) {
      line = { depth, runs: [] };
      depth = 0;
      lines.push(line);
    }
    return line;
  };
  const walk = (node: Node, bold: boolean, italic: boolean, lists: number) => {
    if (node instanceof Text) {
      node.data.split('\n').forEach((text, i) => {
        if (i) {
          open();
          line = null;
        }
        if (text) open().runs.push({ text, bold, italic });
      });
      return;
    }
    const tag = node.nodeName;
    if (tag === 'BR') {
      open(); // a <br> ends its line, so the one that props up an empty block adds nothing extra
      line = null;
      return;
    }
    const block = BLOCK.test(tag);
    if (block) line = null;
    if (tag === 'LI') depth = Math.max(1, lists); // a copied selection can start inside its <ul>
    // Chrome sometimes folds nested tags into a style when inserting HTML.
    const style = node instanceof HTMLElement ? node.style : null;
    const b = bold || tag === 'B' || tag === 'STRONG' || style?.fontWeight === 'bold';
    const i = italic || tag === 'I' || tag === 'EM' || style?.fontStyle === 'italic';
    for (const child of node.childNodes) walk(child, b, i, lists + (tag === 'UL' || tag === 'OL' ? 1 : 0));
    if (tag === 'LI' && depth) open();
    if (block) line = null;
  };
  for (const child of root.childNodes) walk(child, false, false, 0);
  return linesToMarkdown(lines);
}

/** Drives the placeholder. (:empty won't do: browsers leave a <br> behind after deleting everything.) */
export function markEmpty(el: HTMLElement) {
  el.classList.toggle('is-empty', !el.textContent && !el.querySelector('li') && el.childNodes.length < 2);
}

export function setMarkdown(el: HTMLElement, text: string) {
  if (el.childNodes.length && getMarkdown(el) === text) return;
  const caret = document.activeElement === el ? textBeforeCaret(el).length : -1;
  el.innerHTML = markdownToHtml(text);
  markEmpty(el);
  if (caret >= 0) restoreCaret(el, caret);
}

function caretRange(el: HTMLElement): Range | null {
  const sel = getSelection();
  if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return null;
  return sel.getRangeAt(0);
}

function textBeforeCaret(from: HTMLElement): string {
  const caret = caretRange(from);
  if (!caret) return '';
  const r = document.createRange();
  r.setStart(from, 0);
  r.setEnd(caret.startContainer, caret.startOffset);
  return r.toString();
}

function restoreCaret(el: HTMLElement, offset: number) {
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  while (texts.nextNode()) {
    const t = texts.currentNode as Text;
    if (left <= t.length) {
      getSelection()?.collapse(t, left);
      return;
    }
    left -= t.length;
  }
  focusLine(el, -1, 'end');
}

const linesOf = (el: HTMLElement) => el.querySelectorAll<HTMLElement>('div, li');

/** Focus with the caret at the start or end of a line (-1 = the last one). */
export function focusLine(el: HTMLElement, index: number, edge: 'start' | 'end') {
  el.focus();
  const all = linesOf(el);
  const sel = getSelection();
  sel?.selectAllChildren(all[index < 0 ? all.length - 1 : index] ?? el);
  if (edge === 'start') sel?.collapseToStart();
  else sel?.collapseToEnd();
}

function caretBlock(el: HTMLElement): HTMLElement {
  let n: Node | null = caretRange(el)?.startContainer ?? null;
  while (n && n !== el && !BLOCK.test(n.nodeName)) n = n.parentNode;
  return (n as HTMLElement | null) ?? el;
}

/** The bullet whose very start the caret is at, if any. */
export function bulletAtCaretStart(el: HTMLElement): boolean {
  if (!caretRange(el)?.collapsed) return false;
  const li = caretBlock(el).closest('li');
  return !!li && el.contains(li) && !textBeforeCaret(li);
}

export function caretAtStart(el: HTMLElement): boolean {
  const caret = caretRange(el);
  if (!caret?.collapsed) return false;
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(caret.startContainer, caret.startOffset);
  // Blank lines above have no text, so also check that the caret is on the first line.
  return !r.toString() && !getMarkdown(r.cloneContents()).includes('\n');
}

const currentBullet = (el: HTMLElement) => {
  const li = caretBlock(el).closest('li');
  return li && el.contains(li) ? li : null;
};
export const inBullet = (el: HTMLElement) => !!currentBullet(el);

/** Nest the bullet under the one above it. The first bullet of a list has nothing to nest under. */
export function indentBullet(el: HTMLElement) {
  if (currentBullet(el)?.previousElementSibling) document.execCommand('indent');
}

export function isNested(el: HTMLElement): boolean {
  const outer = currentBullet(el)?.parentElement?.parentElement?.closest('ul, ol');
  return !!outer && el.contains(outer);
}

/** One level up; a top-level bullet becomes a plain line. */
export function outdentBullet(el: HTMLElement) {
  document.execCommand(isNested(el) ? 'outdent' : 'insertUnorderedList');
}

/** Select the `length` characters before the caret (all in one text node). */
function selectBack(node: Text, end: number, length: number) {
  getSelection()?.setBaseAndExtent(node, end - length, node, end);
}

/** After a keystroke: "- " or "* " at the start of a line becomes a bullet (in a bullet: nests it), closing ** or * applies the format. */
export function formatAsTyped(el: HTMLElement, e: InputEvent) {
  if (e.inputType !== 'insertText' || e.isComposing) return;
  const caret = caretRange(el);
  const node = caret?.startContainer;
  if (!caret?.collapsed || !(node instanceof Text)) return;
  const at = caret.startOffset;
  const before = node.data.slice(0, at);

  if (/\s$/.test(e.data ?? '') && /^\s*[-*]\s$/.test(before)) {
    const block = caretBlock(el);
    // Inline wrappers (a leftover <span>) don't matter, only whether anything comes before on this line.
    let top: Node = node;
    while (!top.previousSibling && top.parentNode && top.parentNode !== block) top = top.parentNode;
    const prev = top.previousSibling;
    if (prev && prev.nodeName !== 'BR' && !BLOCK.test(prev.nodeName)) return;
    const nest = inBullet(el);
    if (nest && !currentBullet(el)?.previousElementSibling) return;
    selectBack(node, at, at);
    document.execCommand('delete');
    if (nest) indentBullet(el);
    else document.execCommand('insertUnorderedList');
    return;
  }

  if (!e.data?.endsWith('*')) return;
  const m = /(?:^|[^*])((\*{1,3})([^\s*](?:[^*]*[^\s*])?)\2)$/.exec(before);
  if (!m) return;
  const [, typed, marker, text] = m;
  const start = at - typed.length;
  // Remove both markers, then format what was between them.
  selectBack(node, at, marker.length);
  document.execCommand('delete');
  selectBack(node, start + marker.length, marker.length);
  document.execCommand('delete');
  selectBack(node, start + text.length, text.length);
  const formats = [marker.length > 1 && 'bold', marker.length !== 2 && 'italic'].filter((f) => f !== false);
  for (const f of formats) if (!document.queryCommandState(f)) document.execCommand(f);
  getSelection()?.collapseToEnd();
  // Carry on in plain text after the formatted words. Safari forgets this when it's set during the input event,
  // so check again right after; doing it only then would let a fast next keystroke slip in formatted.
  const endFormats = () => {
    if (document.activeElement !== el) return;
    for (const f of formats) if (document.queryCommandState(f)) document.execCommand(f);
  };
  endFormats();
  setTimeout(endFormats);
}

/** Copy as Markdown text, so formatting survives a paste back into the app and into other Markdown apps. */
export function copyMarkdown(el: HTMLElement, e: ClipboardEvent) {
  const range = caretRange(el);
  if (!range || range.collapsed || !e.clipboardData) return;
  e.preventDefault();
  e.clipboardData.setData('text/plain', getMarkdown(range.cloneContents()));
  if (e.type === 'cut') document.execCommand('delete');
}

/** Paste text only (no foreign fonts, colours or images), formatting any Markdown in it. */
export function pasteMarkdown(e: ClipboardEvent) {
  e.preventDefault();
  const text = e.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n');
  if (!text) return;
  const lines = parseLines(text);
  const html = lines.length === 1 && !lines[0].depth ? inlineToHtml(lines[0].runs) : markdownToHtml(text);
  document.execCommand('insertHTML', false, html);
}
