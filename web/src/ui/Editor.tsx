import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { dayPhrase, fromLocalInput, fullDate, timeOfDay, toLocalInput, weekdayLong } from '../lib/dates';
import { wordCount } from '../lib/text';
import { deleteEntry, isDraft, section, selected, updateEntry } from '../store';
import type { Entry } from '../types';
import { DEMO } from '../sync';
import { closeEditor, newEntry } from './actions';
import { askConfirm } from './Confirm';
import {
  autoGrow,
  autoGrowAll,
  editorFields,
  editorState,
  flushEditor,
  hasPendingEdits,
  loadIntoEditor,
  scheduleCommit,
} from './editor-state';
import { openHistory } from './History';
import { IconBack, IconCalendar, IconCopy, IconHistory, IconMore, IconMove, IconPlus, IconShare, IconTrash } from './icons';
import { sectionLabel, wide } from './util';

export function EditorPane() {
  const entry = selected.value;
  const isWide = wide.value;
  const focused = useSignal(false);
  const menuOpen = useSignal(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    editorFields.title = titleRef.current;
    editorFields.body = bodyRef.current;
    editorFields.scroller = scrollRef.current;
    return () => {
      editorFields.title = editorFields.body = editorFields.scroller = null;
    };
  }, []);

  // Load the selected entry into the fields before paint. Also picks up edits that arrive via sync,
  // unless the user has unsaved keystrokes in flight.
  useLayoutEffect(() => {
    if (!entry) {
      if (editorState.id) loadIntoEditor(null);
      return;
    }
    if (entry.deleted) {
      closeEditor();
      return;
    }
    if (entry.id !== editorState.id) {
      loadIntoEditor(entry);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      menuOpen.value = false;
    } else if (entry.text !== editorState.text && !hasPendingEdits()) {
      loadIntoEditor(entry);
    }
  }, [entry]);

  // Re-measure textareas when the pane width changes (rotation, window resize).
  useEffect(() => {
    const ro = new ResizeObserver(() => autoGrowAll());
    if (scrollRef.current) ro.observe(scrollRef.current);
    return () => ro.disconnect();
  }, []);

  const onTitleInput = (e: Event) => {
    const t = e.currentTarget as HTMLTextAreaElement;
    const nl = t.value.indexOf('\n');
    if (nl !== -1) {
      // A multi-line paste into the title: first line stays, the rest flows into the body.
      const b = bodyRef.current!;
      const after = t.value.slice(nl + 1);
      t.value = t.value.slice(0, nl);
      b.value = after + (b.value ? `\n${b.value}` : '');
      b.focus();
      b.setSelectionRange(after.length, after.length);
      autoGrow(b);
    }
    autoGrow(t);
    scheduleCommit();
  };

  const onTitleKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const t = e.currentTarget as HTMLTextAreaElement;
    const b = bodyRef.current!;
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const after = t.value.slice(t.selectionEnd);
      t.value = t.value.slice(0, t.selectionStart);
      if (after) b.value = after + (b.value ? `\n${b.value}` : '');
      autoGrowAll();
      scheduleCommit();
      b.focus();
      b.setSelectionRange(0, 0);
    } else if (e.key === 'ArrowDown' && t.selectionStart === t.value.length) {
      e.preventDefault();
      b.focus();
      b.setSelectionRange(0, 0);
    }
  };

  const onBodyKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const b = e.currentTarget as HTMLTextAreaElement;
    const t = titleRef.current!;
    const atStart = b.selectionStart === 0 && b.selectionEnd === 0;
    if (e.key === 'Backspace' && atStart) {
      // Join the body's first line back onto the title, like deleting a newline in one document.
      e.preventDefault();
      const nl = b.value.indexOf('\n');
      const first = nl === -1 ? b.value : b.value.slice(0, nl);
      const pos = t.value.length;
      t.value += first;
      b.value = nl === -1 ? '' : b.value.slice(nl + 1);
      autoGrowAll();
      scheduleCommit();
      t.focus();
      t.setSelectionRange(pos, pos);
    } else if (e.key === 'ArrowUp' && atStart) {
      e.preventDefault();
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    }
  };

  const onBodyInput = (e: Event) => {
    autoGrow(e.currentTarget as HTMLTextAreaElement);
    scheduleCommit();
  };

  // Tapping the empty space below the text continues writing at the end.
  const onScrollerClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!entry || !target.classList.contains('editor-tap-zone')) return;
    const b = bodyRef.current!;
    b.focus();
    b.setSelectionRange(b.value.length, b.value.length);
  };

  return (
    <section
      class={'editor-pane' + (entry ? ' has-entry' : '')}
      aria-label="Entry"
      // "Done" only appears while a text field is being edited — not when a toolbar button takes focus,
      // which would shift the bar under the pointer mid-click.
      onFocusIn={(e) => (focused.value = (e.target as HTMLElement).tagName === 'TEXTAREA')}
      onFocusOut={(e) => {
        const next = (e as FocusEvent).relatedTarget as HTMLElement | null;
        if (next?.tagName !== 'TEXTAREA' || !(e.currentTarget as HTMLElement).contains(next)) {
          focused.value = false;
          flushEditor();
        }
      }}
    >
      <header class="editor-bar">
        {!isWide && (
          <button class="bar-btn back-btn" onClick={closeEditor}>
            <IconBack />
            <span>{sectionLabel(section.value)}</span>
          </button>
        )}
        <div class="bar-spacer" />
        {entry && <EditorMeta entry={entry} />}
        {entry && (
          <button
            class="icon-btn"
            aria-label="More actions"
            aria-expanded={menuOpen.value}
            onClick={() => (menuOpen.value = !menuOpen.value)}
          >
            <IconMore />
          </button>
        )}
        {focused.value && !isWide && (
          <button
            class="bar-btn done-btn"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
          >
            Done
          </button>
        )}
      </header>

      {menuOpen.value && entry && <EntryMenu entry={entry} onClose={() => (menuOpen.value = false)} />}

      <div class="editor-scroll editor-tap-zone" ref={scrollRef} onClick={onScrollerClick}>
        <div class="editor-col editor-tap-zone">
          {(entry?.kind ?? section.value) === 'idea' ? <IdeaHeader entry={entry} /> : <DateHeader entry={entry} />}
          <textarea
            ref={titleRef}
            class="title-input"
            rows={1}
            placeholder="Title"
            aria-label="Title"
            enterkeyhint="next"
            autocapitalize="sentences"
            spellcheck
            onInput={onTitleInput}
            onKeyDown={onTitleKey}
          />
          <textarea
            ref={bodyRef}
            class="body-input"
            placeholder="Start writing…"
            aria-label="Entry text"
            autocapitalize="sentences"
            spellcheck
            onInput={onBodyInput}
            onKeyDown={onBodyKey}
          />
        </div>
      </div>

      {!entry && isWide && (
        <div class="editor-empty">
          <p>{section.value === 'idea' ? 'Select an idea, or start a new one.' : 'Select an entry, or start a new one.'}</p>
          <button class="pill-btn" onClick={newEntry}>
            <IconPlus width={18} height={18} /> {section.value === 'idea' ? 'New idea' : 'New entry'}
            <kbd>N</kbd>
          </button>
        </div>
      )}
    </section>
  );
}

function DateHeader({ entry }: { entry: Entry | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const date = entry?.date ?? Date.now();

  const openPicker = () => {
    const el = inputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el) return;
    try {
      el.showPicker?.();
    } catch {
      el.focus();
    }
  };

  return (
    <div class="date-header">
      <div class="date-kicker">{weekdayLong(date)}</div>
      <div class="date-line-wrap">
        <button class="date-line" onClick={openPicker} aria-label="Change entry date" tabIndex={entry ? 0 : -1}>
          <span>
            {fullDate(date)} · {timeOfDay(date)}
          </span>
          <IconCalendar width={16} height={16} />
        </button>
        <input
          ref={inputRef}
          class="date-input"
          type="datetime-local"
          tabIndex={-1}
          aria-hidden="true"
          value={toLocalInput(date)}
          onChange={(e) => {
            const t = fromLocalInput((e.currentTarget as HTMLInputElement).value);
            if (entry && t !== null) {
              flushEditor();
              updateEntry(entry.id, { date: t });
            }
          }}
        />
      </div>
    </div>
  );
}

/** Ideas aren't tied to a date: the header shows when the idea started and opens its version history. */
function IdeaHeader({ entry }: { entry: Entry | null }) {
  const versions = entry?.history?.length ?? 0;
  const started = entry?.createdAt ?? Date.now();
  return (
    <div class="date-header">
      <div class="date-kicker">Idea</div>
      <button
        class="date-line"
        onClick={() => entry && openHistory(entry.id)}
        aria-label="Version history"
        tabIndex={entry ? 0 : -1}
      >
        <span>
          Started {dayPhrase(started)}
          {versions > 0 && ` · ${versions} earlier ${versions === 1 ? 'version' : 'versions'}`}
        </span>
        <IconHistory width={16} height={16} />
      </button>
    </div>
  );
}

function EditorMeta({ entry }: { entry: Entry }) {
  const words = wordCount(entry.text);
  return (
    <span class="editor-meta" aria-live="off">
      {words} {words === 1 ? 'word' : 'words'}
      {!isDraft(entry.id) && entry.updatedAt > entry.createdAt + 60_000 && <> · Edited {timeOfDay(entry.updatedAt)}</>}
    </span>
  );
}

function EntryMenu({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    // Defer so the click that opened the menu doesn't immediately close it.
    const t = setTimeout(() => document.addEventListener('pointerdown', onDown), 0);
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const copy = async () => {
    flushEditor();
    try {
      await navigator.clipboard.writeText(entry.text);
    } catch {
      /* ignore */
    }
    onClose();
  };
  const share = async () => {
    flushEditor();
    try {
      await navigator.share({ text: entry.text });
    } catch {
      /* cancelled */
    }
    onClose();
  };
  const isIdea = entry.kind === 'idea';
  const move = () => {
    flushEditor();
    updateEntry(entry.id, { kind: isIdea ? 'journal' : 'idea' });
    onClose();
  };
  const remove = async () => {
    onClose();
    flushEditor();
    const ask = isIdea
      ? 'Delete this idea and its history? It will be removed from all your devices.'
      : 'Delete this entry? It will be removed from all your devices.';
    if (entry.text.trim() && !(await askConfirm(ask, isIdea ? 'Delete Idea' : 'Delete Entry'))) return;
    deleteEntry(entry.id);
    closeEditor();
  };

  return (
    <div class="menu" ref={ref} role="menu">
      <button role="menuitem" onClick={copy}>
        <IconCopy width={18} height={18} /> Copy text
      </button>
      {!DEMO && typeof navigator.share === 'function' && (
        <button role="menuitem" onClick={share}>
          <IconShare width={18} height={18} /> Share…
        </button>
      )}
      {isIdea && (
        <button
          role="menuitem"
          onClick={() => {
            onClose();
            openHistory(entry.id);
          }}
        >
          <IconHistory width={18} height={18} /> History
        </button>
      )}
      <button role="menuitem" onClick={move}>
        <IconMove width={18} height={18} /> {isIdea ? 'Move to Journal' : 'Move to Ideas'}
      </button>
      <button role="menuitem" class="danger" onClick={remove}>
        <IconTrash width={18} height={18} /> {isIdea ? 'Delete idea' : 'Delete entry'}
      </button>
    </div>
  );
}
