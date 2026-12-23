/**
 * Topic map: what the entries are about, how those topics relate, and when they were written about.
 *
 * Everything is worked out from the text on the device: recurring words become topics, and two topics are
 * linked when they keep turning up in the same entries. No model, no network. Pure, so it is unit tested.
 */

export interface TopicDoc {
  id: string;
  text: string;
  /** When the entry is "for" (journal: its date; idea: last edit). */
  time: number;
  /** `readWords(text)`, if the caller already has it. */
  words?: EntryWords;
}

export interface Topic {
  /** Stable id: the base word ("climb"), or two words for a phrase ("olive oil"). */
  key: string;
  /** How it is usually written ("climbing", "Priya"). */
  label: string;
  /** Every spelling counted under this topic, lower-case ("climb", "climbing", "climbed"). */
  words: string[];
  /** Number of entries that mention it. */
  count: number;
  /** Those entries, newest first. */
  entryIds: string[];
  /** The custom topic this is, as the user typed it (see TopicOptions.custom); null for a topic found in the text. */
  custom: string | null;
  /** Their times, oldest first. */
  times: number[];
  /** The middle mention: the centre of when this topic was written about. */
  median: number;
}

export interface TopicLink {
  /** Indexes into `topics`, a < b. */
  a: number;
  b: number;
  /** Entries that mention both. */
  count: number;
  /** 0–1: how much of the two topics' entries overlap (count / √(a.count × b.count)). */
  strength: number;
}

export interface TopicMap {
  topics: Topic[];
  links: TopicLink[];
  /** Time span of the entries read. */
  from: number;
  to: number;
  docs: number;
}

export interface TopicOptions {
  maxTopics?: number;
  /** Words or phrases never shown as topics, as the user typed them. */
  excluded?: readonly string[];
  /** Words, names or phrases always shown as topics if any entry mentions them. */
  custom?: readonly string[];
}

/** Words that say nothing about the subject: grammar, time, and the filler of diary writing. */
const STOP = new Set(
  `a about above across actually after afterwards again against ago ahead all almost alone along already also
although always am among an and another any anybody anyone anything anyway anywhere are around as ask asked
at away back bad be became because become been before began begin behind being below best better between big
bit both bring brought but by call called came can cannot come coming could couple day days decided definitely
did didn different do does doing don done down during each early either else end ended enough especially even
evening ever every everybody everyone everything exactly far feel feeling feels felt few finally find fine
first for found from full get gets getting give given go goes going gone good got great had half happen
happened hard has have having he her here hers herself him himself his honestly hope hour hours how however
i if in instead into is it its itself just keep kept kind knew know last late later least left less let like
little long longer look looked looking lot lots made make making many may maybe me mean might mine minute
minutes month months more morning most mostly much must my myself near nearly need needed never new next nice
night no nobody none nor not nothing now of off often oh ok okay old on once one ones only onto or other others
our ours ourselves out over own part past people perhaps pretty probably put quite rather real really right
said same saw say says second see seem seemed seems seen several she should since small so some somebody
somehow someone something sometimes somewhere soon sort still stuff such sure take taken taking tell than that
the their theirs them themselves then there these they thing things think thinking this those though thought
three through time times to today together told tomorrow tonight too took toward towards tried try trying two
under until up upon us use used using usual usually very want wanted wants was way we week weekend weeks well
went were what whatever when where whether which while who whole whom whose why will with within without
won wonder would yeah year years yes yesterday yet you your yours yourself
monday tuesday wednesday thursday friday saturday sunday january february march april june july august
september october november december mon tue tues wed thu thurs fri sat sun jan feb mar apr jun jul aug sep sept
oct nov dec photo http https www com
four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand third noon midnight
afternoon earlier twice lately recently eventually suddenly basically literally apparently obviously totally
completely absolutely simply truly barely hardly slightly able etc per via plus kinda gonna wanna
give gave giving stay stayed staying start started starting stop stopped turn turned spend spent pick picked
pull pulled bought sat stood heard lost sent show showed wait waited miss missed leave leaving hold held
easy easier easiest harder hardest worse worst happen happens`.split(/\s+/),
);

/** "wanted", "years", "things": an inflection of a stop word is a stop word. */
const isStop = (key: string) => STOP.has(key) || baseCandidates(key).some((c) => c.length > MIN_LENGTH && STOP.has(c));

/** A word, or the punctuation that ends a sentence, or the punctuation that ends a clause. */
const TOKEN = /(#?\p{L}[\p{L}\p{N}'’-]*)|([.!?\n]+)|([,;:()[\]"“”—–/|]+)/gu;
const MIN_LENGTH = 3;

const INITIAL = 0;
const LOWER = 1;
const CAPITAL = 2;

/**
 * One entry read into words. Entries are immutable, so callers can keep this per entry and only re-read the
 * ones that changed (see ui/topics-state.ts).
 */
export interface EntryWords {
  /**
   * Lower-cased words in order, `null` wherever two neighbours are not really adjacent (a stop word or
   * punctuation sat between them), so phrases are only built from words that touch.
   */
  keys: Array<string | null>;
  /** Per word: written lower-case, with a capital mid-sentence (a name), or at the start of a sentence. */
  marks: Uint8Array;
  /** The capitalised spelling of each mid-sentence capital. */
  capitals: Map<string, string>;
  /** Words written as #tags. */
  tags: string[];
  /** How many of `keys` come from the title (the first line). */
  titleLength: number;
}

export function readWords(text: string): EntryWords {
  const keys: Array<string | null> = [];
  const marks: number[] = [];
  const capitals = new Map<string, string>();
  const tags: string[] = [];
  const clean = text.replace(/https?:\/\/\S+/g, ' ').replace(/\[photo\]/g, ' ').trimStart();
  const titleEnd = clean.indexOf('\n');
  let titleLength = -1;
  let initial = true;
  const gap = () => {
    if (keys.length && keys[keys.length - 1] !== null) {
      keys.push(null);
      marks.push(INITIAL);
    }
  };
  for (const m of clean.matchAll(TOKEN)) {
    if (titleLength < 0 && titleEnd >= 0 && (m.index ?? 0) >= titleEnd) titleLength = keys.length;
    if (m[1] === undefined) {
      if (m[2] !== undefined) initial = true;
      gap();
      continue;
    }
    let raw = m[1].replace(/['’-]+$/, '').replace(/['’]s$/i, '');
    const wasInitial = initial;
    initial = false;
    const tag = raw.startsWith('#');
    if (tag) raw = raw.slice(1);
    const key = raw.toLowerCase();
    if (tag ? !key : key.length < MIN_LENGTH || isStop(key) || key.includes("'") || key.includes('’')) {
      gap();
      continue;
    }
    if (tag) tags.push(key);
    const capital = raw[0] !== key[0];
    if (capital && !wasInitial && !capitals.has(key)) capitals.set(key, raw);
    keys.push(key);
    marks.push(wasInitial && !tag ? INITIAL : capital ? CAPITAL : LOWER);
  }
  return { keys, marks: Uint8Array.from(marks), capitals, tags, titleLength: titleLength < 0 ? keys.length : titleLength };
}

interface Form {
  /** Times written with a capital mid-sentence, and that spelling. */
  cap: number;
  capForm: string;
  /** Times written in lower case. Sentence-initial words count as neither. */
  low: number;
  total: number;
}

const undouble = (s: string) => (s.length > 3 && s[s.length - 1] === s[s.length - 2] ? s.slice(0, -1) : '');

/** Simpler spellings a word may be an inflection of: "walks", "walked", "walking" → "walk". */
function baseCandidates(k: string): string[] {
  const n = k.length;
  if (k.endsWith('ies') && n > 4) return [k.slice(0, -3) + 'y'];
  if (k.endsWith('s') && !k.endsWith('ss') && n > 3) return k.endsWith('es') ? [k.slice(0, -1), k.slice(0, -2)] : [k.slice(0, -1)];
  if (k.endsWith('ing') && n > 5) {
    const stem = k.slice(0, -3);
    return [stem + 'e', stem, undouble(stem)];
  }
  if (k.endsWith('ied') && n > 4) return [k.slice(0, -3) + 'y'];
  if (k.endsWith('ed') && n > 4) {
    const stem = k.slice(0, -2);
    return [stem + 'e', stem, undouble(stem)];
  }
  return [];
}

/**
 * Folds inflections together, but only onto a word that itself appears in the journal. That keeps it safe:
 * "running" joins "run" if you also wrote "run"; "morning" is never cut down to "morn".
 */
function canonicalizer(vocab: ReadonlyMap<string, unknown>) {
  const memo = new Map<string, string>();
  const canon = (k: string, depth = 0): string => {
    const hit = memo.get(k);
    if (hit) return hit;
    let out = k;
    if (depth < 3) {
      const base = baseCandidates(k).find((c) => c.length >= MIN_LENGTH && vocab.has(c));
      if (base) out = canon(base, depth + 1);
    }
    memo.set(k, out);
    return out;
  };
  return canon;
}

const PHRASE_SHARE = 0.8;
const LINKS_PER_TOPIC = 3;

/** Matches a typed term as whole words, in any case, with a plural or possessive ending allowed. */
function termPattern(term: string): RegExp {
  const words = term.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?:e?s|['’]s)?(?![\\p{L}\\p{N}])`, 'iu');
}

export function buildTopicMap(docs: readonly TopicDoc[], { maxTopics = 36, excluded = [], custom = [] }: TopicOptions = {}): TopicMap {
  const sorted = docs.filter((d) => d.text.trim()).sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1));
  const empty: TopicMap = { topics: [], links: [], from: sorted[0]?.time ?? 0, to: sorted[sorted.length - 1]?.time ?? 0, docs: sorted.length };
  if (sorted.length < 3) return empty;
  // A topic has to recur. In a long journal, twice can be a coincidence.
  const minCount = sorted.length < 30 ? 2 : 3;

  const read = sorted.map((d) => d.words ?? readWords(d.text));
  const forms = new Map<string, Form>();
  const tags = new Set<string>();
  for (const w of read) {
    for (let i = 0; i < w.keys.length; i++) {
      const k = w.keys[i];
      if (k === null) continue;
      let f = forms.get(k);
      if (!f) forms.set(k, (f = { cap: 0, capForm: k, low: 0, total: 0 }));
      f.total++;
      if (w.marks[i] === LOWER) f.low++;
      else if (w.marks[i] === CAPITAL) f.cap++;
    }
    for (const [k, raw] of w.capitals) {
      const f = forms.get(k);
      if (f && f.capForm === k) f.capForm = raw;
    }
    for (const t of w.tags) tags.add(t);
  }

  // 1. Fold inflections ("walked" → "walk").
  const canon = canonicalizer(forms);
  const variants = new Map<string, string[]>();
  for (const k of forms.keys()) {
    const c = canon(k);
    const list = variants.get(c);
    if (list) list.push(k);
    else variants.set(c, [k]);
  }
  const streams = read.map((w) => w.keys.map((k) => (k === null ? null : canon(k))));
  const single = new Map<string, number>();
  for (const s of streams) for (const k of new Set(s)) if (k !== null) single.set(k, (single.get(k) ?? 0) + 1);
  // The user's lists, turned into the same keys topics use ("Climbing" → "climb" if that is the base word).
  const termKey = (term: string) => term.toLowerCase().split(/\s+/).filter(Boolean).map((w) => canon(w)).join(' ');
  const excludedKeys = new Set(excluded.map(termKey));
  const wanted = custom.map((term) => ({ term: term.trim(), key: termKey(term) })).filter((c) => c.key && !excludedKeys.has(c.key));
  const wantedWords = new Set(wanted.map((c) => c.key));
  const frequent = (k: string | null | undefined): k is string =>
    k != null && ((single.get(k) ?? 0) >= minCount || tags.has(k) || wantedWords.has(k));

  // 2. Words that nearly always sit side by side are one topic ("olive oil", "New York").
  const pair = new Map<string, number>();
  for (const s of streams) {
    const seen = new Set<string>();
    for (let i = 0; i + 1 < s.length; i++) {
      const a = s[i];
      const b = s[i + 1];
      if (a !== b && frequent(a) && frequent(b)) seen.add(`${a} ${b}`);
    }
    for (const k of seen) pair.set(k, (pair.get(k) ?? 0) + 1);
  }
  const phrases = new Set<string>();
  for (const [k, n] of pair) {
    const [a, b] = k.split(' ');
    if (n >= minCount && n >= PHRASE_SHARE * (single.get(a) ?? 0) && n >= PHRASE_SHARE * (single.get(b) ?? 0)) phrases.add(k);
  }

  // 3. Which entries mention which topic.
  const mentions = new Map<string, number[]>();
  const inTitles = new Map<string, number>();
  streams.forEach((s, doc) => {
    const seen = new Set<string>();
    const titled = new Set<string>();
    const add = (k: string, i: number) => {
      seen.add(k);
      if (i < read[doc].titleLength) titled.add(k);
    };
    for (let i = 0; i < s.length; i++) {
      const a = s[i];
      if (!frequent(a)) continue;
      const b = s[i + 1];
      if (phrases.size && b != null && phrases.has(`${a} ${b}`)) add(`${a} ${b}`, i++);
      else add(a, i);
    }
    for (const k of seen) {
      const list = mentions.get(k);
      if (list) list.push(doc);
      else mentions.set(k, [doc]);
    }
    for (const k of titled) inTitles.set(k, (inTitles.get(k) ?? 0) + 1);
  });

  // Custom topics. A single word usually matches a topic found above, inflections included. Anything else
  // (a phrase, or a word the reader skips, like "morning") is looked for in the text as typed.
  const pinned = new Map<string, string>();
  const typed = new Map<string, string>();
  for (const { term, key } of wanted) {
    if (!mentions.has(key)) {
      const pattern = termPattern(term);
      const list: number[] = [];
      sorted.forEach((d, doc) => pattern.test(d.text) && list.push(doc));
      if (!list.length) continue;
      mentions.set(key, list);
      typed.set(key, term);
    }
    if (!pinned.has(key)) pinned.set(key, term);
  }

  // The spelling to show: the commonest form of each word, capitalised if that is how it is written
  // mid-sentence (names).
  const spelling = (part: string) => {
    const best = (variants.get(part) ?? [part]).reduce((p, c) => ((forms.get(c)?.total ?? 0) > (forms.get(p)?.total ?? 0) ? c : p));
    const f = forms.get(best);
    return f && f.cap > f.low ? f.capForm : best;
  };
  const label = (k: string) => typed.get(k) ?? k.split(' ').map(spelling).join(' ');

  // 4. Keep the most written-about. Three things say "this is a subject, not just a word": being in a
  // title (counts twice), being a name (people and places), and being a #tag (which needs no repeat).
  // A phrase typed as a custom topic is shown the way it was typed, so it is not treated as a name.
  const weight = (k: string, n: number) => {
    const name = !typed.has(k) && label(k) !== k;
    return (n + (inTitles.get(k) ?? 0)) * (name ? 1.5 : 1) * (tags.has(k) ? 2 : 1);
  };
  const ranked = [...mentions.entries()]
    .filter(([k, list]) => !excludedKeys.has(k) && (list.length >= minCount || tags.has(k) || pinned.has(k)))
    .map(([k, list]) => ({ k, list, w: weight(k, list.length) }))
    .sort((x, y) => y.w - x.w || (x.k < y.k ? -1 : 1));
  // Custom topics always get a place; the rest fill what is left.
  const chosen = [...ranked.filter((c) => pinned.has(c.k)), ...ranked.filter((c) => !pinned.has(c.k))]
    .slice(0, maxTopics)
    // Biggest first: the map draws topic 0 in the middle.
    .sort((x, y) => y.list.length - x.list.length || y.w - x.w || (x.k < y.k ? -1 : 1))
    .map(({ k, list }) => [k, list] as const);

  const topics: Topic[] = chosen.map(([key, list]) => {
    const times = list.map((i) => sorted[i].time);
    return {
      key,
      label: label(key),
      words: typed.has(key) ? [key] : key.split(' ').flatMap((part) => variants.get(part) ?? [part]),
      custom: pinned.get(key) ?? null,
      count: list.length,
      entryIds: list.map((i) => sorted[i].id).reverse(),
      times,
      median: times[times.length >> 1],
    };
  });

  // 5. Link topics that share entries; keep each topic's strongest few so the picture stays readable.
  const perDoc: number[][] = sorted.map(() => []);
  chosen.forEach(([, list], t) => list.forEach((doc) => perDoc[doc].push(t)));
  const n = topics.length;
  const together = new Map<number, number>();
  for (const list of perDoc) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const id = list[i] * n + list[j];
        together.set(id, (together.get(id) ?? 0) + 1);
      }
    }
  }
  const all: TopicLink[] = [];
  for (const [id, count] of together) {
    if (count < 2) continue;
    const a = Math.floor(id / n);
    const b = id % n;
    all.push({ a, b, count, strength: count / Math.sqrt(topics[a].count * topics[b].count) });
  }
  all.sort((x, y) => y.strength - x.strength || y.count - x.count || x.a - y.a || x.b - y.b);
  const degree = new Array<number>(n).fill(0);
  const links = all.filter((l) => {
    if (degree[l.a] >= LINKS_PER_TOPIC && degree[l.b] >= LINKS_PER_TOPIC) return false;
    degree[l.a]++;
    degree[l.b]++;
    return true;
  });

  return { ...empty, topics, links };
}

/** Topics linked to `index`, strongest first. */
export function relatedTopics(map: TopicMap, index: number): Array<{ index: number; link: TopicLink }> {
  return map.links.filter((l) => l.a === index || l.b === index).map((link) => ({ index: link.a === index ? link.b : link.a, link }));
}

/** 0 (the oldest entry) to 1 (the newest): where a moment falls in the journal's time span. */
export function recency(t: number, from: number, to: number): number {
  return to > from ? Math.min(1, Math.max(0, (t - from) / (to - from))) : 1;
}

export interface TimeBin {
  /** Start (inclusive) and end (exclusive), local time, aligned to calendar months. */
  start: number;
  end: number;
  /** Length in months: 1, 3, 6, 12, 24… */
  months: number;
}

const STEPS = [1, 3, 6, 12, 24, 60, 120];

/** Splits a time span into at most `maxBins` equal calendar periods, using the finest step that fits. */
export function timeBins(from: number, to: number, maxBins: number): TimeBin[] {
  const a = new Date(from);
  const b = new Date(to);
  const first = a.getFullYear() * 12 + a.getMonth();
  const last = b.getFullYear() * 12 + b.getMonth();
  const months = STEPS.find((s) => Math.floor(last / s) - Math.floor(first / s) + 1 <= Math.max(1, maxBins)) ?? STEPS[STEPS.length - 1];
  const bins: TimeBin[] = [];
  for (let m = Math.floor(first / months) * months; m <= last; m += months) {
    bins.push({ start: new Date(Math.floor(m / 12), m % 12, 1).getTime(), end: new Date(Math.floor((m + months) / 12), (m + months) % 12, 1).getTime(), months });
  }
  return bins;
}

/** How many of `times` (sorted ascending) fall in each bin. */
export function countByBin(times: readonly number[], bins: readonly TimeBin[]): number[] {
  const counts = new Array<number>(bins.length).fill(0);
  let i = 0;
  for (const t of times) {
    while (i < bins.length - 1 && t >= bins[i].end) i++;
    if (t >= bins[i].start && t < bins[i].end) counts[i]++;
  }
  return counts;
}
