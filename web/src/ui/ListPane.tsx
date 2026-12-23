import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import {
  dayPhrase,
  dayNumber,
  isAnniversary,
  longDate,
  monthKey,
  monthYear,
  sameDay,
  timeOfDay,
  weekdayShort,
  yearsAgo,
} from '../lib/dates';
import { bodyAfterTitle, highlightParts, matches, searchTerms, snippet, summarize, wordCount } from '../lib/text';
import { ideas, loaded, query, section, selectedId, timeline } from '../store';
import { syncStatus } from '../sync';
import type { Entry, EntryKind } from '../types';
import { clearSearch, newEntry, openEntry, showSection } from './actions';
import { IconClose, IconCloud, IconCloudOff, IconPlus, IconSearch, IconSettings, IconTopics } from './icons';
import { openSettings } from './Settings';
import { closeTopics, openTopics, topicsOpen } from './TopicsPane';
import { memo, wide } from './util';

const FIRST_RENDER = 60;
const PAGE = 150;

interface Group {
  key: number;
  label: string;
  items: Entry[];
}

/** Journal entries are grouped by the month they are dated; ideas by the month they were last edited. */
const groupTime = (e: Entry) => (e.kind === 'idea' ? e.updatedAt : e.date);

function groupByMonth(list: Entry[]): Group[] {
  const groups: Group[] = [];
  for (const e of list) {
    const t = groupTime(e);
    const key = monthKey(t);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(e);
    else groups.push({ key, label: monthYear(t), items: [e] });
  }
  return groups;
}

const SECTIONS: Array<[EntryKind, string]> = [
  ['journal', 'Journal'],
  ['idea', 'Ideas'],
];


export function ListPane() {
  const isWide = wide.value;
  const q = query.value.trim();
  const terms = q ? searchTerms(q) : null;
  const kind = section.value;
  const all = kind === 'idea' ? ideas.value : timeline.value;
  const list = terms ? all.filter((e) => matches(e.text, terms)) : all;
  const limit = useSignal(FIRST_RENDER);
  const shown = list.length > limit.value ? list.slice(0, limit.value) : list;
  const groups = groupByMonth(shown);
  const sel = selectedId.value;

  return (
    <section class="list-pane" aria-label="Entries">
      <div class="list-scroll">
        <header class="list-header">
          <div class="list-header-row">
            <h1 class="app-title">Mind Log</h1>
            <div class="header-actions">
              <SyncButton />
              <button
                class={'icon-btn' + (topicsOpen.value ? ' is-on' : '')}
                aria-label="Topics"
                aria-pressed={topicsOpen.value}
                title="Topics"
                onClick={() => (topicsOpen.value && !sel ? closeTopics() : openTopics())}
              >
                <IconTopics />
              </button>
              <button class="icon-btn" aria-label="Settings" onClick={() => openSettings()}>
                <IconSettings />
              </button>
              {isWide && (
                <button
                  class="icon-btn accent"
                  aria-label={kind === 'idea' ? 'New idea' : 'New entry'}
                  title={kind === 'idea' ? 'New idea (N)' : 'New entry (N)'}
                  onClick={newEntry}
                >
                  <IconPlus />
                </button>
              )}
            </div>
          </div>
          <p class="today-line">{longDate(Date.now())}</p>
          <SectionTabs />
          {isWide && <SearchField />}
        </header>

        {!terms && kind === 'journal' && <OnThisDay list={all} />}

        {terms && (
          <p class="result-count" role="status">
            {list.length === 0 ? 'No matches' : countLabel(list.length, kind)}
          </p>
        )}

        {groups.map((g) => (
          <section class="month" key={g.key}>
            <h2 class="month-title">{g.label}</h2>
            <ol class="card">
              {g.items.map((e, i) => (
                <EntryRow
                  key={e.id}
                  entry={e}
                  showDate={kind === 'journal' && (i === 0 || !sameDay(e.date, g.items[i - 1].date))}
                  q={q}
                  selected={sel === e.id}
                />
              ))}
            </ol>
          </section>
        ))}

        {list.length > shown.length && <LoadMore onVisible={() => (limit.value += PAGE)} />}

        {loaded.value && !all.length && <EmptyState kind={kind} />}

        <div class="list-end" />
      </div>
      {!isWide && <BottomBar />}
    </section>
  );
}

function countLabel(n: number, kind: EntryKind): string {
  if (kind === 'idea') return n === 1 ? '1 idea' : `${n} ideas`;
  return n === 1 ? '1 entry' : `${n} entries`;
}

function SectionTabs() {
  const current = section.value;
  return (
    <div class="segmented tabs" role="tablist" aria-label="Section">
      {SECTIONS.map(([kind, label]) => (
        <button
          key={kind}
          role="tab"
          aria-selected={current === kind}
          class={current === kind ? 'on' : ''}
          onClick={() => showSection(kind)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const EntryRow = memo(function EntryRow({
  entry,
  showDate,
  q,
  selected,
}: {
  entry: Entry;
  showDate: boolean;
  q: string;
  selected: boolean;
}) {
  const terms = q ? searchTerms(q) : [];
  const { title, preview } = summarize(entry);
  const body = terms.length ? snippet(bodyAfterTitle(entry.text), terms) : preview;
  const words = wordCount(entry.text);
  const isIdea = entry.kind === 'idea';
  const versions = entry.history?.length ?? 0;
  return (
    <li class={'row' + (selected ? ' is-selected' : '') + (showDate ? ' first-of-day' : '') + (isIdea ? ' is-idea' : '')}>
      <button class="row-btn" onClick={() => openEntry(entry.id)}>
        {!isIdea && (
          <span class="row-date" aria-hidden={!showDate}>
            {showDate && (
              <>
                <span class="row-dow">{weekdayShort(entry.date)}</span>
                <span class="row-day">{dayNumber(entry.date)}</span>
              </>
            )}
          </span>
        )}
        <span class="row-main">
          <span class="row-title">
            {title ? <Hl text={title} terms={terms} /> : <em>{isIdea ? 'New Idea' : 'New Entry'}</em>}
          </span>
          {body && (
            <span class="row-preview">
              <Hl text={body} terms={terms} />
            </span>
          )}
          <span class="row-meta">
            {isIdea ? `Edited ${dayPhrase(entry.updatedAt)}` : timeOfDay(entry.date)}
            {words > 0 && ` · ${words} ${words === 1 ? 'word' : 'words'}`}
            {versions > 0 && ` · ${versions} earlier ${versions === 1 ? 'version' : 'versions'}`}
          </span>
        </span>
      </button>
    </li>
  );
});

function Hl({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  return (
    <>
      {highlightParts(text, terms).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}
    </>
  );
}

function OnThisDay({ list }: { list: Entry[] }) {
  const now = Date.now();
  const hit = list.find((e) => isAnniversary(e.date, now));
  if (!hit) return null;
  const { title, preview } = summarize(hit);
  return (
    <button class="otd" onClick={() => openEntry(hit.id)}>
      <span class="otd-label">On this day · {yearsAgo(hit.date, now)}</span>
      <span class="otd-title">{title}</span>
      {preview && <span class="otd-preview">{preview}</span>}
    </button>
  );
}

function SearchField() {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <label class="search-field">
      <IconSearch width={18} height={18} />
      <input
        ref={inputRef}
        id="search"
        type="search"
        placeholder={section.value === 'idea' ? 'Search ideas' : 'Search journal'}
        autocomplete="off"
        enterkeyhint="search"
        value={query.value}
        onInput={(e) => (query.value = (e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            clearSearch();
            inputRef.current?.blur();
          }
        }}
      />
      {query.value && (
        <button class="clear-btn" aria-label="Clear search" onClick={clearSearch}>
          <IconClose width={14} height={14} />
        </button>
      )}
    </label>
  );
}

/** iPhone: search + new entry live at the bottom, in thumb reach. */
function BottomBar() {
  const searching = useSignal(false);
  const active = searching.value || !!query.value;
  return (
    <div class="bottom-bar">
      <div
        class="bottom-search"
        onFocusIn={() => (searching.value = true)}
        onFocusOut={() => (searching.value = false)}
      >
        <SearchField />
      </div>
      {active ? (
        <button
          class="bar-btn cancel-btn"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            clearSearch();
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          Cancel
        </button>
      ) : (
        <button class="fab" aria-label={section.value === 'idea' ? 'New idea' : 'New entry'} onClick={newEntry}>
          <IconPlus width={26} height={26} />
        </button>
      )}
    </div>
  );
}

/** Only shown once sync is set up — a crossed-out cloud on first launch reads as an error. */
function SyncButton() {
  const s = syncStatus.value;
  if (s === 'off') return null;
  const label =
    s === 'syncing'
        ? 'Syncing…'
        : s === 'idle'
          ? 'Synced'
          : s === 'offline'
            ? 'Offline — changes are saved on this device'
            : s === 'unauthorized'
              ? 'Sync token rejected'
              : 'Sync problem';
  const bad = s === 'error' || s === 'unauthorized';
  return (
    <button
      class={`icon-btn sync-btn sync-${s}`}
      aria-label={label}
      title={label}
      onClick={() => openSettings('sync')}
    >
      {s === 'offline' || bad ? <IconCloudOff /> : <IconCloud />}
      {bad && <span class="sync-dot" />}
    </button>
  );
}

function LoadMore({ onVisible }: { onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && onVisible(), {
      rootMargin: '800px',
    });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  });
  return <div ref={ref} class="load-more" />;
}

function EmptyState({ kind }: { kind: EntryKind }) {
  return (
    <div class="empty">
      <p class="empty-title">{kind === 'idea' ? 'Room to think.' : 'A fresh page.'}</p>
      <p class="empty-body">
        Tap <span class="empty-plus">+</span>{' '}
        {kind === 'idea'
          ? 'to start a note you can keep coming back to. Each day you change it, the previous version is kept.'
          : "to write your first entry. It's dated today automatically."}
      </p>
    </div>
  );
}
