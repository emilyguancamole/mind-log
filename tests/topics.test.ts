import { describe, expect, it } from 'vitest';
import { layoutGraph, LABEL_HEIGHT } from '../web/src/lib/graph-layout';
import { buildTopicMap, countByBin, recency, relatedTopics, timeBins, type TopicDoc } from '../web/src/lib/topics';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 10).getTime();
const docs = (texts: string[]): TopicDoc[] => texts.map((text, i) => ({ id: `e${i}`, text, time: T0 + i * 10 * DAY }));
const keys = (texts: string[]) => buildTopicMap(docs(texts)).topics.map((t) => t.key);

describe('buildTopicMap', () => {
  const journal = docs([
    'Run by the river\nShort run before work. Knee felt fine.',
    'Garden\nPlanted tomatoes and basil. Priya came over to help.',
    'Running again\nWe ran the river loop, then I watered the tomatoes.',
    'Dinner with Priya\nShe brought basil from her garden. We talked about the river walk.',
    'Rest day\nNothing much. Read a little.',
    'Long run\nRiver path all the way to the bridge. Priya cheered at the finish.',
  ]);
  const map = buildTopicMap(journal);
  const topic = (key: string) => map.topics.find((t) => t.key === key);

  it('finds recurring words and ignores filler', () => {
    expect(map.topics.map((t) => t.key)).toEqual(expect.arrayContaining(['river', 'run', 'priya', 'garden', 'tomatoes', 'basil']));
    for (const filler of ['day', 'little', 'felt', 'nothing']) expect(topic(filler)).toBeUndefined();
  });

  it('counts each entry once and lists entries newest first', () => {
    expect(topic('river')?.count).toBe(4);
    expect(topic('river')?.entryIds).toEqual(['e5', 'e3', 'e2', 'e0']);
    expect(topic('river')?.times).toEqual([0, 2, 3, 5].map((i) => T0 + i * 10 * DAY));
  });

  it('folds inflections onto a word that appears in the journal', () => {
    expect(topic('run')?.count).toBe(3); // run, running; "ran" is irregular and stays out
    expect(topic('running')).toBeUndefined();
    expect(topic('run')?.label).toBe('run');
    expect(topic('tomatoes')?.count).toBe(2); // "tomato" is never written, so the plural stays as it is
  });

  it('keeps the capital on names, not on sentence starts', () => {
    expect(topic('priya')?.label).toBe('Priya');
    expect(topic('garden')?.label).toBe('garden');
  });

  it('links topics that share entries, with a 0–1 strength', () => {
    const river = map.topics.findIndex((t) => t.key === 'river');
    const run = map.topics.findIndex((t) => t.key === 'run');
    const link = map.links.find((l) => l.a === Math.min(river, run) && l.b === Math.max(river, run));
    expect(link?.count).toBe(3);
    expect(link?.strength).toBeCloseTo(3 / Math.sqrt(4 * 3));
    expect(relatedTopics(map, run).map((r) => map.topics[r.index].key)).toContain('river');
    for (const l of map.links) expect(l.a).toBeLessThan(l.b);
  });

  it('reports the time span and the middle mention', () => {
    expect(map.from).toBe(T0);
    expect(map.to).toBe(T0 + 50 * DAY);
    expect(topic('priya')?.median).toBe(T0 + 30 * DAY);
  });

  it('leaves out hidden topics and respects maxTopics', () => {
    expect(buildTopicMap(journal, { excluded: ['river'] }).topics.some((t) => t.key === 'river')).toBe(false);
    expect(buildTopicMap(journal, { maxTopics: 2 }).topics).toHaveLength(2);
  });

  it('excludes a word however it is typed, inflections included', () => {
    const excluded = (term: string) => buildTopicMap(journal, { excluded: [term] }).topics.map((t) => t.key);
    expect(excluded('Running')).not.toContain('run');
    expect(excluded('PRIYA')).not.toContain('priya');
    expect(excluded('river')).toContain('run');
  });

  it('always shows a custom topic, even one mentioned once', () => {
    const map2 = buildTopicMap(journal, { custom: ['knee'], maxTopics: 3 });
    const knee = map2.topics.find((t) => t.key === 'knee');
    expect(knee).toMatchObject({ count: 1, custom: 'knee', entryIds: ['e0'] });
    expect(map2.topics).toHaveLength(3);
    expect(map.topics.every((t) => !t.custom)).toBe(true);
  });

  it('matches a custom single word with its inflections, and marks an existing topic as custom', () => {
    const run = buildTopicMap(journal, { custom: ['Running'] }).topics.find((t) => t.key === 'run');
    expect(run).toMatchObject({ count: 3, custom: 'Running', label: 'run' });
  });

  it('finds custom phrases and skipped words in the text as typed', () => {
    const map2 = buildTopicMap(journal, { custom: ['River Path', 'day', 'unicorn'] });
    const topic2 = (key: string) => map2.topics.find((t) => t.key === key);
    expect(topic2('river path')).toMatchObject({ label: 'River Path', count: 1, custom: 'River Path', entryIds: ['e5'] });
    expect(topic2('day')?.count).toBe(1); // "Rest day": a filler word, unless you ask for it
    expect(topic2('unicorn')).toBeUndefined(); // never written about, so nothing to show
  });

  it('lets an exclusion win over a custom topic', () => {
    expect(buildTopicMap(journal, { custom: ['knee'], excluded: ['knee'] }).topics.some((t) => t.key === 'knee')).toBe(false);
  });

  it('is deterministic and does not depend on input order', () => {
    expect(buildTopicMap([...journal].reverse())).toEqual(map);
  });

  it('needs a few entries before it says anything', () => {
    expect(buildTopicMap(journal.slice(0, 2)).topics).toEqual([]);
    expect(buildTopicMap([]).docs).toBe(0);
  });

  it('joins words that almost always appear together into one topic', () => {
    const k = keys(['Olive oil and bread', 'More olive oil today', 'Bought olive oil. Bread too', 'Bread again']);
    expect(k).toContain('olive oil');
    expect(k).not.toContain('olive');
    expect(k).toContain('bread');
  });

  it('does not build phrases across punctuation or stop words', () => {
    const k = keys(['Coffee, balcony', 'Coffee. Balcony', 'Coffee on the balcony']);
    expect(k).toEqual(expect.arrayContaining(['coffee', 'balcony']));
    expect(k).not.toContain('coffee balcony');
  });

  it('treats a #tag as a topic even when it appears once', () => {
    const map2 = buildTopicMap(docs(['A walk #health', 'Reading at home', 'Work was fine']));
    expect(map2.topics.map((t) => t.key)).toEqual(['health']);
  });

  it('ignores links, photo markers, contractions and possessives', () => {
    const k = keys(['Mom’s soup https://soup.example/recipe [photo]', "Mom didn't call", 'Soup for Mom']);
    expect(k.sort()).toEqual(['mom', 'soup']);
  });

  it('drops inflected filler words but keeps look-alikes', () => {
    const k = keys(['Wanted more news', 'Years of news', 'Wanted it for years', 'news']);
    expect(k).toEqual(['news']);
  });

  it('prefers names and title words when there is not room for everything', () => {
    // "piano", "scales" and "Ana" are each in two entries; piano is in the titles and Ana is a name.
    const texts = ['Piano\nscales and coffee', 'Piano\nscales, coffee', 'Lunch\nwith Ana. Then coffee', 'Notes\nSaw Ana. coffee'];
    const top = (n: number) => buildTopicMap(docs(texts), { maxTopics: n }).topics.map((t) => t.label);
    expect(top(2)).toEqual(['coffee', 'piano']);
    expect(top(3)).toEqual(['coffee', 'piano', 'Ana']);
    expect(top(4)).toContain('scales');
  });

  it('requires three mentions once the journal is long', () => {
    const many = docs([...Array.from({ length: 30 }, (_, i) => `Entry ${i} zzzfiller`), 'kayak trip', 'kayak again']);
    expect(buildTopicMap(many).topics.some((t) => t.key === 'kayak')).toBe(false);
  });
});

describe('time helpers', () => {
  it('recency runs from 0 at the oldest entry to 1 at the newest', () => {
    expect(recency(5, 0, 10)).toBe(0.5);
    expect(recency(-1, 0, 10)).toBe(0);
    expect(recency(3, 3, 3)).toBe(1);
  });

  it('bins by month when the span fits', () => {
    const bins = timeBins(new Date(2026, 0, 15).getTime(), new Date(2026, 3, 2).getTime(), 12);
    expect(bins.map((b) => [new Date(b.start).getMonth(), b.months])).toEqual([[0, 1], [1, 1], [2, 1], [3, 1]]);
    expect(bins[0].end).toBe(bins[1].start);
  });

  it('falls back to quarters, then years', () => {
    const from = new Date(2023, 1, 1).getTime();
    const to = new Date(2026, 10, 1).getTime();
    const quarters = timeBins(from, to, 16);
    expect(quarters[0].months).toBe(3);
    expect(new Date(quarters[0].start).getMonth()).toBe(0);
    expect(quarters).toHaveLength(16);
    expect(timeBins(from, to, 6).map((b) => new Date(b.start).getFullYear())).toEqual([2023, 2024, 2025, 2026]);
  });

  it('counts times per bin', () => {
    const bins = timeBins(new Date(2026, 0, 1).getTime(), new Date(2026, 2, 31).getTime(), 12);
    const at = (m: number, d: number) => new Date(2026, m, d).getTime();
    expect(countByBin([at(0, 3), at(0, 20), at(2, 1)], bins)).toEqual([2, 0, 1]);
  });
});

describe('layoutGraph', () => {
  const nodes = Array.from({ length: 24 }, (_, i) => ({ r: 6 + (i % 5) * 3, labelWidth: 40 + (i % 4) * 14 }));
  const links = Array.from({ length: 20 }, (_, i) => ({ a: i, b: (i * 7 + 3) % 24, strength: 0.3 + (i % 3) * 0.2 })).filter((l) => l.a !== l.b);
  const [W, H] = [900, 620];
  const pts = layoutGraph(nodes, links, W, H);

  it('keeps every circle and label inside the box', () => {
    pts.forEach((p, i) => {
      expect(p.x - nodes[i].labelWidth / 2).toBeGreaterThanOrEqual(0);
      expect(p.x + nodes[i].labelWidth / 2).toBeLessThanOrEqual(W);
      expect(p.y - nodes[i].r).toBeGreaterThanOrEqual(0);
      expect(p.y + nodes[i].r + LABEL_HEIGHT).toBeLessThanOrEqual(H);
    });
  });

  it('leaves no two nodes (with their labels) overlapping', () => {
    const box = (i: number) => {
      const w = Math.max(nodes[i].r, nodes[i].labelWidth / 2);
      return { l: pts[i].x - w, r: pts[i].x + w, t: pts[i].y - nodes[i].r, b: pts[i].y + nodes[i].r + LABEL_HEIGHT };
    };
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [box(i), box(j)];
        expect(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b, `nodes ${i} and ${j} overlap`).toBe(false);
      }
    }
  });

  it('puts linked nodes closer together than unlinked ones, on average', () => {
    const dist = (a: number, b: number) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
    const linked = links.map((l) => dist(l.a, l.b));
    const allPairs: number[] = [];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) allPairs.push(dist(i, j));
    const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    expect(mean(linked)).toBeLessThan(mean(allPairs) * 0.8);
  });

  it('is deterministic and handles the trivial cases', () => {
    expect(layoutGraph(nodes, links, W, H)).toEqual(pts);
    expect(layoutGraph([], [], W, H)).toEqual([]);
    expect(layoutGraph([{ r: 10, labelWidth: 30 }], [], 200, 100)).toEqual([{ x: 100, y: 50 }]);
  });
});
