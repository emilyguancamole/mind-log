import { signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { dayLabel, dayPhrase, fullDate } from '../lib/dates';
import { splitTitle, summarizeText, wordCount } from '../lib/text';
import { markdownToHtml } from '../lib/markdown';
import { entries, restoreVersion } from '../store';
import type { Version } from '../types';
import { flushEditor } from './editor-state';
import { IconBack, IconClose } from './icons';

/** Version history for one idea: a list of earlier days, each readable and restorable. */
const historyFor = signal<string | null>(null);
export const isHistoryOpen = () => historyFor.value !== null;
export function openHistory(id: string) {
  flushEditor();
  historyFor.value = id;
}

const words = (text: string) => {
  const n = wordCount(text);
  return `${n} ${n === 1 ? 'word' : 'words'}`;
};

export function HistorySheet() {
  const id = historyFor.value;
  const entry = id ? entries.value.get(id) : undefined;
  const viewing = useSignal<Version | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const close = () => {
    historyFor.value = null;
    viewing.value = null;
  };

  useEffect(() => {
    if (!id) return;
    sheetRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (viewing.value) viewing.value = null;
      else close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [id]);

  if (!entry || entry.deleted) return null;
  const versions = [...(entry.history ?? [])].reverse();
  const v = viewing.value;

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Version history" tabIndex={-1} ref={sheetRef}>
        <header class="sheet-bar">
          {v ? (
            <button class="bar-btn back-btn" onClick={() => (viewing.value = null)}>
              <IconBack />
              <span>History</span>
            </button>
          ) : (
            <h2>History</h2>
          )}
          <button class="icon-btn" aria-label="Close history" onClick={close}>
            <IconClose />
          </button>
        </header>

        {v ? (
          <>
            <div class="sheet-scroll">
              <p class="version-when">
                {fullDate(v.savedAt)} · {words(v.text)}
              </p>
              <VersionText text={v.text} />
            </div>
            <div class="sheet-foot">
              <button
                class="pill-btn primary"
                onClick={() => {
                  restoreVersion(entry.id, v.day);
                  close();
                }}
              >
                Restore this version
              </button>
              <span class="hint">Your current text is kept in History.</span>
            </div>
          </>
        ) : (
          <div class="sheet-scroll">
            <ol class="card version-list">
              <li class="row is-idea">
                <button class="row-btn" onClick={close}>
                  <span class="row-main">
                    <span class="row-title">Current</span>
                    <span class="row-meta">
                      Edited {dayPhrase(entry.updatedAt)} · {words(entry.text)}
                    </span>
                  </span>
                </button>
              </li>
              {versions.map((ver) => (
                <li class="row is-idea" key={ver.day}>
                  <button class="row-btn" onClick={() => (viewing.value = ver)}>
                    <span class="row-main">
                      <span class="row-title">{dayLabel(ver.savedAt)}</span>
                      <span class="row-preview">{summarizeText(ver.text).preview || summarizeText(ver.text).title}</span>
                      <span class="row-meta">{words(ver.text)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p class="hint">
              {versions.length
                ? 'One version is kept for each day you change this idea.'
                : 'No earlier versions yet. The first time you change this idea on a later day, today’s text is kept here.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function VersionText({ text }: { text: string }) {
  const { title, body } = splitTitle(text);
  return (
    <article class="version-text">
      <h3>{title}</h3>
      {/* markdownToHtml escapes the text */}
      {body && <div class="rich-text" dangerouslySetInnerHTML={{ __html: markdownToHtml(body) }} />}
    </article>
  );
}
