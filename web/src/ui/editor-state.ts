import { joinTitle, splitTitle } from '../lib/text';
import { updateEntry } from '../store';
import type { Entry } from '../types';
import { getMarkdown, setMarkdown } from './rich-text';

/**
 * The editor uses uncontrolled fields (fast typing, no caret jumps on iOS): a <textarea> for the title and a
 * contenteditable for the formatted body (see rich-text.ts). They commit to the store on a short debounce, so the list isn't re-rendered on every keystroke.
 */

export const editorFields: {
  title: HTMLTextAreaElement | null;
  body: HTMLElement | null;
  scroller: HTMLElement | null;
} = { title: null, body: null, scroller: null };

/** Which entry the fields currently show, and the text last loaded/committed. */
export const editorState: { id: string | null; text: string } = { id: null, text: '' };

const COMMIT_MS = 350;
let timer: ReturnType<typeof setTimeout> | undefined;
let pending = false;

const supportsFieldSizing = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');

export function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el || supportsFieldSizing) return;
  const scroller = editorFields.scroller;
  const keep = scroller?.scrollTop ?? 0;
  el.style.height = '0px';
  el.style.height = `${el.scrollHeight}px`;
  if (scroller) scroller.scrollTop = keep;
}

export function autoGrowAll() {
  autoGrow(editorFields.title);
}

function setValuePreservingCaret(el: HTMLTextAreaElement, value: string) {
  if (el.value === value) return;
  const active = document.activeElement === el;
  const { selectionStart: s, selectionEnd: e } = el;
  el.value = value;
  if (active) el.setSelectionRange(Math.min(s, value.length), Math.min(e, value.length));
}

export function loadIntoEditor(entry: Entry | null) {
  const { title, body } = splitTitle(entry?.text ?? '');
  if (editorFields.title) setValuePreservingCaret(editorFields.title, title);
  if (editorFields.body) setMarkdown(editorFields.body, body);
  editorState.id = entry?.id ?? null;
  editorState.text = entry?.text ?? '';
  pending = false;
  clearTimeout(timer);
  autoGrowAll();
}

export function hasPendingEdits() {
  return pending;
}

export function scheduleCommit() {
  pending = true;
  clearTimeout(timer);
  timer = setTimeout(flushEditor, COMMIT_MS);
}

/** Write whatever is in the fields to the store right now (on close, switch, or app backgrounding). */
export function flushEditor() {
  clearTimeout(timer);
  if (!pending) return;
  pending = false;
  const { title, body } = editorFields;
  const id = editorState.id;
  if (!id || !title || !body) return;
  const text = joinTitle(title.value, getMarkdown(body));
  if (text === editorState.text) return;
  editorState.text = text;
  updateEntry(id, { text });
}
