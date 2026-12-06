import { createEntry, finalizeEntry, query, section, selectedId, setSection } from '../store';
import type { EntryKind } from '../types';
import { editorFields, flushEditor, loadIntoEditor } from './editor-state';

/**
 * Navigation actions. The important one is `newEntry` (a journal entry or an idea, depending on the tab):
 * it must focus the editor *synchronously inside the tap handler* — iOS only raises the keyboard for focus()
 * calls made during a user gesture. That's why the editor is always mounted (just off-screen) instead of
 * being rendered after the tap.
 */

function leaveCurrent() {
  flushEditor();
  const prev = selectedId.value;
  if (prev) finalizeEntry(prev);
}

export function newEntry() {
  leaveCurrent();
  const e = createEntry(section.value);
  loadIntoEditor(e);
  editorFields.title?.focus({ preventScroll: true });
  selectedId.value = e.id;
}

export function openEntry(id: string) {
  if (selectedId.value === id) return;
  leaveCurrent();
  selectedId.value = id;
}

export function closeEditor() {
  leaveCurrent();
  (document.activeElement as HTMLElement | null)?.blur?.();
  selectedId.value = null;
}

/** Switch between the Journal and Ideas tabs. */
export function showSection(kind: EntryKind) {
  setSection(kind);
}

export function clearSearch() {
  query.value = '';
}
