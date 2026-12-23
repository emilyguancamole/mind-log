import { selectedId } from '../store';
import { closeEditor, newEntry } from './actions';
import { isConfirmOpen } from './Confirm';
import { isHistoryOpen } from './History';
import { settingsOpen } from './Settings';
import { closeTopics, manageTopicsOpen, selectedTopic, topicsOpen } from './TopicsPane';
import { isTyping, wide } from './util';

/**
 * Mac keyboard flow: N = new entry, / = search, Esc = leave the editor, ⌘↩ = done.
 * (⌘N is reserved by Safari/Chrome for "new window", so plain N is the reliable one.)
 */
export function installShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (settingsOpen.value || isHistoryOpen() || isConfirmOpen() || e.defaultPrevented) return;
    if (manageTopicsOpen.value) {
      if (e.key === 'Escape') manageTopicsOpen.value = false;
      return;
    }
    const typing = isTyping(document.activeElement);

    if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        newEntry();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('search')?.focus();
        return;
      }
    }

    if (e.key === 'Escape' && topicsOpen.value && !selectedId.value && !typing) {
      if (selectedTopic.value) selectedTopic.value = null;
      else closeTopics();
      return;
    }

    if (e.key === 'Escape' && selectedId.value) {
      const el = document.activeElement as HTMLElement | null;
      if (typing && wide.value && el?.closest('.editor-pane')) el.blur();
      else if (!el?.closest('.list-pane')) closeEditor();
      return;
    }

    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && selectedId.value) {
      e.preventDefault();
      if (wide.value) (document.activeElement as HTMLElement | null)?.blur();
      else closeEditor();
    }
  });
}
