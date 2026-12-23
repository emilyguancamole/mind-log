import { signal, useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { dayLabel, monthNarrow, monthSpan, periodLabel } from '../lib/dates';
import { LABEL_HEIGHT, layoutGraph } from '../lib/graph-layout';
import { bodyAfterTitle, highlightWords, snippet, summarize } from '../lib/text';
import {
  buildTopicMap,
  countByBin,
  readWords,
  recency,
  relatedTopics,
  timeBins,
  type EntryWords,
  type TimeBin,
  type Topic,
  type TopicMap,
} from '../lib/topics';
import { withoutTerm, withTerm, type TopicList } from '../lib/topic-prefs';
import { settings, updateSettings } from '../settings';
import { entries, loaded, section, selectedId, setTopicPrefs, topicPrefs } from '../store';
import type { Entry, TopicPrefs } from '../types';
import { openEntry } from './actions';
import { IconBack, IconClose, IconList } from './icons';
import { closeTopics, manageTopicsOpen, selectedTopic, topicsOpen } from './TopicsPane';
import { sectionLabel, wide } from './util';

type Mode = 'map' | 'time';
const mode = signal<Mode>('map');

// ---- analysis: off the launch path, cached per entry, and never while you are typing ----

/** Entries are immutable, so an entry's words only need reading once. */
const wordsOf = new WeakMap<Entry, EntryWords>();
const entryTime = (e: Entry) => (e.kind === 'idea' ? e.updatedAt : e.date);
const SLICE_MS = 8;

/** Reads the journal in short slices so a long one never freezes the screen. */
async function analyse(all: ReadonlyMap<string, Entry>, maxTopics: number, prefs: TopicPrefs, live: () => boolean) {
  const docs = [];
  let sliceStart = performance.now();
  for (const e of all.values()) {
    if (e.deleted || e.kind === 'config') continue;
    let words = wordsOf.get(e);
    if (!words) {
      wordsOf.set(e, (words = readWords(e.text)));
      if (performance.now() - sliceStart > SLICE_MS) {
        await new Promise((r) => setTimeout(r));
        if (!live()) return null;
        sliceStart = performance.now();
      }
    }
    docs.push({ id: e.id, text: e.text, time: entryTime(e), words });
  }
  return buildTopicMap(docs, { maxTopics, excluded: prefs.excluded, custom: prefs.custom });
}

interface Analysis {
  of: ReadonlyMap<string, Entry>;
  maxTopics: number;
  prefs: TopicPrefs;
  map: TopicMap;
}
let lastAnalysis: Analysis | null = null;

function useTopicMap(maxTopics: number): TopicMap | null {
  // While an entry is open on top of this screen, keep what we have: no re-reading on every keystroke.
  const visible = topicsOpen.value && !selectedId.value;
  const all = visible ? entries.value : entries.peek();
  const prefs = visible ? topicPrefs.value : topicPrefs.peek();
  const fresh = (a: Analysis | null) => !!a && a.of === all && a.maxTopics === maxTopics && a.prefs === prefs;
  const result = useSignal<Analysis | null>(lastAnalysis);
  useEffect(() => {
    if (!visible || fresh(result.value)) return;
    let live = true;
    void analyse(all, maxTopics, prefs, () => live).then((map) => {
      if (!live || !map) return;
      result.value = lastAnalysis = { of: all, maxTopics, prefs, map };
    });
    return () => {
      live = false;
    };
  }, [visible, all, maxTopics, prefs]);
  return result.value?.map ?? null;
}

// ---- screen ----

export function TopicsView() {
  const isWide = wide.value;
  const map = useTopicMap(isWide ? 36 : 22);
  const index = map && selectedTopic.value ? map.topics.findIndex((t) => t.key === selectedTopic.value) : -1;
  const topic = map && index >= 0 ? map.topics[index] : null;
  const prefs = topicPrefs.value;
  const select = (key: string | null) => (selectedTopic.value = key);

  // Topics hidden before exclusions synced were kept per device: move them into the shared list, once.
  const legacy = settings.value.hiddenTopics;
  useEffect(() => {
    if (!loaded.value || !legacy?.length) return;
    setTopicPrefs(legacy.reduce((p, term) => withTerm(p, 'excluded', term), topicPrefs.peek()));
    updateSettings({ hiddenTopics: undefined });
  }, [loaded.value, legacy]);

  const detail = map && topic && (
    <TopicDetail
      map={map}
      index={index}
      onSelect={select}
      onExclude={() => {
        // A custom topic stops being one; anything else goes on the excluded list.
        const kept = topic.custom ? withoutTerm(prefs, 'custom', topic.custom) : prefs;
        setTopicPrefs(withTerm(kept, 'excluded', topic.label));
        select(null);
      }}
    />
  );

  return (
    <>
      <header class="editor-bar topics-bar">
        {!isWide && (
          <button class="bar-btn back-btn" onClick={closeTopics}>
            <IconBack />
            <span>{sectionLabel(section.value)}</span>
          </button>
        )}
        <div class="bar-spacer" />
        <div class="segmented" role="tablist" aria-label="View">
          {(['map', 'time'] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode.value === m} class={mode.value === m ? 'on' : ''} onClick={() => (mode.value = m)}>
              {m === 'map' ? 'Map' : 'Over time'}
            </button>
          ))}
        </div>
        <button class="icon-btn" aria-label="Manage topics" title="Custom topics and excluded words" onClick={() => (manageTopicsOpen.value = true)}>
          <IconList />
        </button>
        {isWide && (
          <button class="icon-btn" aria-label="Close topics" onClick={closeTopics}>
            <IconClose />
          </button>
        )}
      </header>

      <div class="topics-main">
        <div class="topics-stage">
          <div class="topics-head">
            <h2>Topics</h2>
            {map && map.topics.length > 0 && (
              <>
                <p class="topics-sub">
                  {map.docs} entries · {monthSpan(map.from, map.to)}
                </p>
                <Legend map={map} />
              </>
            )}
          </div>
          {!map ? (
            <p class="topics-note" role="status">
              Reading your journal…
            </p>
          ) : !map.topics.length ? (
            <p class="topics-note">
              {map.docs < 3 ? 'Topics appear once you have a few entries.' : 'No topic comes up more than once yet. Keep writing and they will appear here.'}{' '}
              <button class="link-btn" onClick={() => (manageTopicsOpen.value = true)}>
                Add your own
              </button>
            </p>
          ) : (
            <Measured class={'topics-canvas is-' + mode.value}>
              {(w, h) =>
                mode.value === 'map' ? (
                  <TopicGraph map={map} width={w} height={h} selected={index} lift={!isWide && !!topic} onSelect={select} />
                ) : (
                  <TopicTimeline map={map} width={w} selected={index} onSelect={select} />
                )
              }
            </Measured>
          )}
          {map && !topic && prefs.custom.length + prefs.excluded.length > 0 && (
            <p class="topics-foot">
              {[prefs.custom.length && `${prefs.custom.length} custom`, prefs.excluded.length && `${prefs.excluded.length} excluded`].filter(Boolean).join(' · ')} ·{' '}
              <button class="link-btn" onClick={() => (manageTopicsOpen.value = true)}>
                Manage
              </button>
            </p>
          )}
        </div>

        {isWide ? <aside class="topics-side">{detail || <HowToRead />}</aside> : detail && <div class="topics-sheet">{detail}</div>}
      </div>
      {manageTopicsOpen.value && <ManageTopics map={map} />}
    </>
  );
}

/** Renders its children with the measured size of the box they are in. */
function Measured({ class: cls, children }: { class: string; children: (width: number, height: number) => ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useSignal<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      // Zero while the pane is hidden behind the editor (two-pane layout): keep the last real size.
      if (w && h && (size.value?.[0] !== w || size.value?.[1] !== h)) size.value = [w, h];
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div class={cls} ref={ref}>
      {size.value && children(size.value[0], size.value[1])}
    </div>
  );
}

/** Colour means one thing everywhere on this screen: when. Pale = earlier, strong = more recent. */
type Span = readonly [from: number, to: number];
function whenColor(t: number, [from, to]: Span): string {
  const pct = Math.round(recency(t, from, to) * 100);
  return `color-mix(in oklab, var(--topic-recent) ${pct}%, var(--topic-early))`;
}
const journalSpan = (map: TopicMap): Span => [map.from, map.to];
/**
 * On the map a topic gets one colour, for the middle of when it was written about. Those middles bunch up
 * (most topics run for months), so the scale runs from the earliest topic to the latest, not across the
 * whole journal: otherwise everything would be the same mid-blue.
 */
function topicSpan(map: TopicMap): Span {
  const mids = map.topics.map((t) => t.median);
  return [Math.min(...mids), Math.max(...mids)];
}

function Legend({ map }: { map: TopicMap }) {
  const onMap = mode.value === 'map';
  return (
    <p class="topics-legend">
      <span>{onMap ? 'Earlier' : monthSpan(map.from, map.from)}</span>
      <span class="legend-ramp" aria-hidden="true" />
      <span>{onMap ? 'Recent' : monthSpan(map.to, map.to)}</span>
      <span class="legend-note">{onMap ? 'Colour shows when you wrote about a topic most' : 'Bigger dot, more entries'}</span>
    </p>
  );
}

function HowToRead() {
  return (
    <div class="topics-how">
      <h3>How to read this</h3>
      <p>Each circle is a word or name that keeps coming up. Bigger means more entries.</p>
      <p>A line joins two topics that often appear in the same entry.</p>
      <p>Colour shows when: pale for early in your journal, strong for recent.</p>
      <p>Select a topic to see its entries, or to remove it from the map.</p>
      <p>
        An outlined circle is a topic you added.{' '}
        <button class="link-btn" onClick={() => (manageTopicsOpen.value = true)}>
          Manage topics
        </button>
      </p>
    </div>
  );
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// ---- map ----

const LABEL_FONT_PX = 12.5;
let measureCtx: CanvasRenderingContext2D | null | undefined;
function labelWidth(text: string, family: string): number {
  if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 7;
  measureCtx.font = `500 ${LABEL_FONT_PX}px ${family}`;
  return Math.ceil(measureCtx.measureText(text).width);
}

const nodeRadius = (count: number, max: number) => 5 + 14 * Math.sqrt(count / max);

function TopicGraph({
  map,
  width,
  height,
  selected,
  lift,
  onSelect,
}: {
  map: TopicMap;
  width: number;
  height: number;
  selected: number;
  /** A sheet covers the lower part of the map (iPhone): slide the map up so the selected topic stays in view. */
  lift: boolean;
  onSelect: (key: string | null) => void;
}) {
  const hover = useSignal(-1);
  const { topics, links } = map;
  const max = topics[0]?.count ?? 1;
  const points = useMemo(() => {
    const family = getComputedStyle(document.body).fontFamily;
    const nodes = topics.map((t) => ({ r: nodeRadius(t.count, max), labelWidth: labelWidth(t.label, family) }));
    return layoutGraph(nodes, links, width, height);
  }, [map, width, height]);

  const span = useMemo(() => topicSpan(map), [map]);

  const focus = hover.value >= 0 ? hover.value : selected;
  const near = useMemo(() => new Set(focus >= 0 ? [focus, ...relatedTopics(map, focus).map((r) => r.index)] : []), [map, focus]);

  // How much of the map the sheet leaves showing, measured from the sheet itself once it is on screen.
  const svgRef = useRef<SVGSVGElement>(null);
  const shift = useSignal(0);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    const sheet = lift ? svg?.closest('.topics-main')?.querySelector('.topics-sheet') : null;
    if (!svg || !sheet || selected < 0) {
      shift.value = 0;
      return;
    }
    const top = svg.parentElement!.getBoundingClientRect().top;
    const visible = sheet.getBoundingClientRect().top - top;
    const y = points[selected].y;
    const r = nodeRadius(topics[selected].count, max);
    shift.value = y + r + LABEL_HEIGHT + 12 > visible ? Math.round(y - visible / 2) : 0;
  }, [lift, selected, points]);

  return (
    <svg
      class={'topic-graph' + (focus >= 0 ? ' has-focus' : '')}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label="Topic map"
      ref={svgRef}
      style={{ transform: `translateY(${-shift.value}px)` }}
      onClick={(e) => e.target === e.currentTarget && onSelect(null)}
    >
      <g>
        {links.map((l) => {
          const on = focus === l.a || focus === l.b;
          return (
            <line
              key={`${l.a}-${l.b}`}
              class={'topic-link' + (on ? ' is-on' : '')}
              x1={points[l.a].x}
              y1={points[l.a].y}
              x2={points[l.b].x}
              y2={points[l.b].y}
              stroke-width={1 + 2 * l.strength}
              stroke-opacity={on ? 0.9 : 0.22 + 0.5 * l.strength}
            />
          );
        })}
      </g>
      {topics.map((t, i) => {
        const r = nodeRadius(t.count, max);
        const cls = 'topic-node' + (i === selected ? ' is-selected' : '') + (focus >= 0 && !near.has(i) ? ' is-dim' : '') + (t.custom ? ' is-custom' : '');
        const pick = () => onSelect(i === selected ? null : t.key);
        return (
          <g
            key={t.key}
            class={cls}
            transform={`translate(${points[i].x} ${points[i].y})`}
            role="button"
            tabIndex={0}
            aria-pressed={i === selected}
            aria-label={`${t.label}, ${t.custom ? 'custom topic, ' : ''}${plural(t.count, 'entry', 'entries')}, ${monthSpan(t.times[0], t.times[t.times.length - 1])}`}
            onClick={pick}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              pick();
            }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && (hover.value = i)}
            onPointerLeave={() => (hover.value = -1)}
          >
            <title>{`${t.label}: ${plural(t.count, 'entry', 'entries')}`}</title>
            {/* Generous invisible target: the smallest circles are 12 px across. */}
            <rect class="topic-hit" x={-22} y={-Math.max(22, r)} width={44} height={Math.max(22, r) + r + LABEL_HEIGHT + 2} />
            {i === selected && <circle class="topic-ring" r={r + 4} />}
            <circle class="topic-dot" r={r} style={{ fill: whenColor(t.median, span) }} />
            <text class="topic-label" y={r + 13}>
              {t.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---- over time ----

const LABEL_COL = 104;
const COUNT_COL = 30;
const MIN_COL = 15;

function TopicTimeline({ map, width, selected, onSelect }: { map: TopicMap; width: number; selected: number; onSelect: (key: string | null) => void }) {
  const { bins, rows, peak } = useMemo(() => {
    const bins = timeBins(map.from, map.to, Math.max(4, Math.floor((width - LABEL_COL - COUNT_COL) / MIN_COL)));
    // Most recently active first, so the picture reads like the journal: newest at the top.
    const rows = map.topics
      .map((topic, index) => ({ topic, index, counts: countByBin(topic.times, bins) }))
      .sort((a, b) => b.topic.median - a.topic.median || b.topic.count - a.topic.count);
    return { bins, rows, peak: Math.max(1, ...rows.flatMap((r) => r.counts)) };
  }, [map, width]);
  const col = (width - LABEL_COL - COUNT_COL) / bins.length;
  const maxDot = Math.min(18, col - 2);
  const columns = `${LABEL_COL}px repeat(${bins.length}, 1fr) ${COUNT_COL}px`;

  return (
    <div class="topic-time" style={{ '--columns': columns }}>
      <div class="time-row time-axis" aria-hidden="true">
        <span />
        {bins.map((b, i) => (
          <span key={b.start} class="time-tick">
            <AxisLabel bin={b} first={i === 0} />
          </span>
        ))}
        <span />
      </div>
      <ol>
        {rows.map(({ topic, index, counts }) => (
          <li key={topic.key}>
            <button
              class={'time-row' + (index === selected ? ' is-selected' : '')}
              aria-pressed={index === selected}
              aria-label={`${topic.label}, ${plural(topic.count, 'entry', 'entries')}, ${monthSpan(topic.times[0], topic.times[topic.times.length - 1])}`}
              onClick={() => onSelect(index === selected ? null : topic.key)}
            >
              <span class="time-label">{topic.label}</span>
              {counts.map((n, i) => {
                const d = n ? Math.max(4, maxDot * Math.sqrt(n / peak)) : 0;
                return (
                  <span key={i} class="time-cell" title={n ? `${periodLabel(bins[i].start, bins[i].months)}: ${plural(n, 'entry', 'entries')}` : undefined}>
                    {n > 0 && <i style={{ width: `${d}px`, height: `${d}px`, background: whenColor((bins[i].start + bins[i].end) / 2, journalSpan(map)) }} />}
                  </span>
                );
              })}
              <span class="time-count">{topic.count}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Month initials under a year that is printed once, at its start (and at the very first column). */
function AxisLabel({ bin, first }: { bin: TimeBin; first: boolean }) {
  const d = new Date(bin.start);
  const yearStart = d.getMonth() === 0;
  return (
    <>
      {(first || yearStart) && <b>{d.getFullYear()}</b>}
      {bin.months === 1 && <span>{monthNarrow(bin.start)}</span>}
    </>
  );
}

// ---- one topic ----

function TopicDetail({ map, index, onSelect, onExclude }: { map: TopicMap; index: number; onSelect: (key: string | null) => void; onExclude: () => void }) {
  const topic = map.topics[index];
  const limit = useSignal(8);
  useEffect(() => {
    limit.value = 8;
  }, [topic.key]);
  const related = relatedTopics(map, index);
  const all = entries.value;
  const list = topic.entryIds.map((id) => all.get(id)).filter((e): e is Entry => !!e && !e.deleted);
  const shown = list.slice(0, limit.value);

  return (
    <div class="topic-detail" key={topic.key}>
      <header class="topic-detail-head">
        <div>
          <h3>{topic.label}</h3>
          <p>
            {topic.custom && 'Custom · '}
            {plural(topic.count, 'entry', 'entries')} · {monthSpan(topic.times[0], topic.times[topic.times.length - 1])}
          </p>
        </div>
        <button class="icon-btn" aria-label="Close topic" onClick={() => onSelect(null)}>
          <IconClose />
        </button>
      </header>

      <Activity topic={topic} map={map} />

      {related.length > 0 && (
        <div class="topic-related">
          <h4>Often written about with</h4>
          <div class="chips">
            {related.map(({ index: i, link }) => (
              <button key={map.topics[i].key} class="chip" onClick={() => onSelect(map.topics[i].key)} title={`${plural(link.count, 'entry', 'entries')} mention both`}>
                <i style={{ background: whenColor(map.topics[i].median, topicSpan(map)) }} />
                {map.topics[i].label}
                <span>{link.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <h4>Entries</h4>
      <ol class="card">
        {shown.map((e) => (
          <TopicEntry key={e.id} entry={e} words={topic.words} />
        ))}
      </ol>
      {list.length > shown.length && (
        <button class="link-btn topic-more" onClick={() => (limit.value = list.length)}>
          Show all {list.length}
        </button>
      )}
      <button class="link-btn topic-hide" onClick={onExclude}>
        Remove from topics
      </button>
    </div>
  );
}

// ---- custom topics and excluded words ----

function ManageTopics({ map }: { map: TopicMap | null }) {
  const prefs = topicPrefs.value;
  const close = () => (manageTopicsOpen.value = false);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Before paint, so the sheet never takes focus back from a field the user has already tapped.
  useLayoutEffect(() => sheetRef.current?.focus(), []);
  const found = (term: string) => map?.topics.find((t) => t.custom === term)?.count ?? 0;

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Manage topics" tabIndex={-1} ref={sheetRef}>
        <header class="sheet-bar">
          <h2>Manage topics</h2>
          <button class="icon-btn" aria-label="Close" onClick={close}>
            <IconClose />
          </button>
        </header>
        <div class="sheet-scroll">
          <TermList
            list="custom"
            title="Custom topics"
            hint="Always on the map, however rarely they come up. Add a word, a name or a phrase."
            placeholder="Add a topic"
            terms={prefs.custom}
            count={map ? found : undefined}
          />
          <TermList
            list="excluded"
            title="Excluded words"
            hint="Never shown as topics. Take one off the list to let it back in."
            placeholder="Exclude a word"
            terms={prefs.excluded}
          />
          <p class="hint terms-note">Both lists sync to your other devices.</p>
        </div>
      </div>
    </div>
  );
}

function TermList({
  list,
  title,
  hint,
  placeholder,
  terms,
  count,
}: {
  list: TopicList;
  title: string;
  hint: string;
  placeholder: string;
  terms: readonly string[];
  /** Entries that mention a term; omit to show no counts. */
  count?: (term: string) => number;
}) {
  const draft = useSignal('');
  const add = (e: Event) => {
    e.preventDefault();
    setTopicPrefs(withTerm(topicPrefs.peek(), list, draft.value));
    draft.value = '';
  };
  return (
    <section class="group">
      <h3>{title}</h3>
      <p class="hint">{hint}</p>
      <form class="term-add" onSubmit={add}>
        <input
          type="text"
          value={draft.value}
          onInput={(e) => (draft.value = e.currentTarget.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={40}
          autocapitalize="off"
          autocomplete="off"
          enterkeyhint="done"
        />
        <button class="pill-btn" type="submit" disabled={!draft.value.trim()}>
          Add
        </button>
      </form>
      {terms.length > 0 && (
        <ul class="terms" aria-label={title}>
          {terms.map((term) => (
            <li key={term} class="term">
              <span class="term-text">{term}</span>
              {count && (
                <span class="term-count" title={count(term) ? undefined : 'No entry mentions this yet'}>
                  {count(term)}
                </span>
              )}
              <button aria-label={`Remove ${term}`} onClick={() => setTopicPrefs(withoutTerm(topicPrefs.peek(), list, term))}>
                <IconClose />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** When this topic was written about: one thin bar per period, across the whole journal. */
function Activity({ topic, map }: { topic: Topic; map: TopicMap }) {
  const bins = useMemo(() => timeBins(map.from, map.to, 24), [map]);
  const counts = countByBin(topic.times, bins);
  const peak = Math.max(1, ...counts);
  return (
    <div class="topic-activity" role="img" aria-label={`Entries per period, ${monthSpan(map.from, map.to)}`}>
      <div class="activity-bars">
        {counts.map((n, i) => (
          <span key={i} title={`${periodLabel(bins[i].start, bins[i].months)}: ${plural(n, 'entry', 'entries')}`}>
            {n > 0 && <i style={{ height: `${Math.max(12, (n / peak) * 100)}%`, background: whenColor((bins[i].start + bins[i].end) / 2, journalSpan(map)) }} />}
          </span>
        ))}
      </div>
      <div class="activity-axis">
        <span>{monthSpan(map.from, map.from)}</span>
        <span>{monthSpan(map.to, map.to)}</span>
      </div>
    </div>
  );
}

function TopicEntry({ entry, words }: { entry: Entry; words: string[] }) {
  const { title, preview } = summarize(entry);
  const body = snippet(bodyAfterTitle(entry.text), words, 140) || preview;
  const mark = (text: string) => highlightWords(text, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text));
  return (
    <li class="row is-idea">
      <button class="row-btn" onClick={() => openEntry(entry.id)}>
        <span class="row-main">
          <span class="row-title">{title ? mark(title) : <em>Untitled</em>}</span>
          {body && <span class="row-preview">{mark(body)}</span>}
          <span class="row-meta">
            {dayLabel(entryTime(entry))}
            {entry.kind === 'idea' && ' · Idea'}
          </span>
        </span>
      </button>
    </li>
  );
}
