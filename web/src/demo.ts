import { dayKey } from './lib/dates';
import { importEntries, timeline } from './store';
import type { Entry } from './types';

/** Sample entries for the demo build / screenshots. Dates are relative to "now" so the demo always looks current. */

const DAY = 86_400_000;

function at(daysAgo: number, hour: number, minute: number, now: Date): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  return d.getTime() - daysAgo * DAY;
}

const SAMPLES: Array<[daysAgo: number, hour: number, minute: number, text: string]> = [
  [0, 7, 42, 'Morning pages\nWoke up before the alarm for once. Coffee on the balcony, the street still blue and quiet. I want this week to be about finishing things, not starting new ones.'],
  [1, 21, 8, 'Long walk after dinner\nTook the river path all the way to the bridge. Talked to Mom for almost an hour — she sounded happier than she has in months.'],
  [3, 18, 30, 'Dinner with Priya\nShe’s moving to Lisbon in the spring. We made a list of everything we still want to do in the city before she goes.'],
  [4, 8, 5, 'Grocery list\noat milk, lemons, sourdough, basil, parmesan, the good olive oil'],
  [6, 22, 47, 'Couldn’t sleep\nKept thinking about the conversation at work. I think I was more defensive than I needed to be. Tomorrow: ask Sam for coffee and just listen.'],
  [9, 10, 20, 'Saturday market\nPeaches are done for the year. Bought apples and a tiny pumpkin for the windowsill.'],
  [16, 19, 2, 'Climbing gym\nFinally sent the purple V3 on the overhang wall. Forearms are toast.'],
  [24, 9, 0, 'Quarterly reset\nWhat went well: shipped the prototype, ran three times a week. What didn’t: too many late nights. One change: phone stays in the kitchen after 10.'],
  [38, 16, 45, 'First frost\nScraped the windshield with a library card. Winter is not messing around this year.'],
  [365, 20, 10, 'One year in the new apartment\nThe plants survived. I didn’t think they would. Neither did I, honestly — but here we are.'],
];

/** Ideas: [days since last edit, current text, earlier versions as [days ago, text]]. */
const IDEAS: Array<[daysAgo: number, text: string, history: Array<[daysAgo: number, text: string]>]> = [
  [
    0,
    'Ideas for the journaling app\n- the + button has to be instant\n- open to recent entries, not a blank page\n- dark mode that feels like paper at night\n- an Ideas tab for notes that grow over time',
    [
      [6, 'Ideas for the journaling app\n- the + button has to be instant'],
      [2, 'Ideas for the journaling app\n- the + button has to be instant\n- open to recent entries, not a blank page\n- dark mode that feels like paper at night'],
    ],
  ],
  [
    2,
    'Book notes: The Overstory\n“The best time to plant a tree was twenty years ago. The second-best time is now.”\n\nPatricia’s chapters are the heart of it. Trees as a slow conversation.',
    [[9, 'Book notes: The Overstory\n“The best time to plant a tree was twenty years ago. The second-best time is now.”']],
  ],
  [5, 'Trip planning: Kyoto\nPhilosopher’s Path early in the morning, Nishiki market for lunch, and somewhere quiet for tea.', []],
  [40, 'Gift ideas\nMom: the ceramic pour-over set\nSam: climbing chalk bag, the green one', []],
];

/**
 * A year of older entries, so Topics has something to show. Each theme has its own season (the garden in
 * summer, piano a year ago, climbing lately), which is what gives the map its spread of colour.
 */
interface Theme {
  /** Relative likelihood, by how many months ago the entry is. */
  weight: (monthsAgo: number) => number;
  titles: string[];
  lines: string[];
}
const between = (from: number, to: number, w = 1) => (m: number) => (m >= from && m <= to ? w : 0);
const THEMES: Theme[] = [
  {
    weight: (m) => (m < 5 ? 2.2 : 1),
    titles: ['Morning run', 'Run by the river', 'Long run', 'Easy run'],
    lines: [
      'Ran the river loop before work. Legs felt heavy for the first mile, then fine.',
      'Six miles along the river with the running club. My knee held up.',
      'Long run out to the bridge and back. The half marathon feels possible now.',
      'Easy run in the rain. Nobody else on the river path.',
      'Skipped the run. My knee is sore again, so I stretched instead.',
      'Signed up for the half marathon. The training plan is on the fridge.',
    ],
  },
  {
    weight: between(4, 9, 2.4),
    titles: ['In the garden', 'Garden notes', 'Tomatoes'],
    lines: [
      'Planted tomatoes and basil in the raised bed. The soil was still cold.',
      'The tomatoes are taller than the fence. Watered the garden before breakfast.',
      'Picked the first tomatoes and ate them warm, with basil and salt.',
      'Slugs got the lettuce. Spent the evening in the garden with a torch.',
      'Mom asked about the garden. She wants cuttings from the rosemary.',
      'Pulled up the tomato plants and turned the compost. The garden looks bare.',
    ],
  },
  {
    weight: between(0, 5, 2.2),
    titles: ['Climbing gym', 'Bouldering with Sam', 'Climbing night'],
    lines: [
      'Climbing gym with Sam after work. Fell off the same overhang four times.',
      'First time on the lead wall. Sam belayed and talked me through the clips.',
      'Forearms gave out early at the climbing gym. Stayed for the stretching class.',
      'Sent the blue route on the slab wall. Sam filmed it.',
      'Bought my own climbing shoes. They hurt in exactly the right way.',
    ],
  },
  {
    weight: () => 1.1,
    titles: ['Coffee with Priya', 'Call with Priya', 'Dinner at Priya’s'],
    lines: [
      'Coffee with Priya at the place by the station. She is thinking about leaving her job.',
      'Priya came over and we cooked dinner. She brought wine and stayed late.',
      'Long call with Priya. Lisbon keeps coming up.',
      'Priya and I walked along the river after lunch and talked about nothing in particular.',
      'Priya told me about the Lisbon offer. I am happy for her, and a little sad.',
    ],
  },
  {
    weight: (m) => (m < 6 ? 1.8 : 0.9),
    titles: ['Work notes', 'After the review', 'Late at the office', 'Prototype day'],
    lines: [
      'Demo of the prototype went better than expected. Sam asked good questions.',
      'The deadline moved again. I stayed late at the office and regretted it.',
      'Good meeting with the team about the prototype. We cut two features.',
      'Review at work. The feedback was fair: I need to delegate more.',
      'Couldn’t focus at work. Too many meetings, not enough sleep.',
      'Shipped the prototype to the first customers. The team went out for dinner.',
    ],
  },
  {
    weight: () => 0.6,
    titles: ['Awake at four', 'Slept in', 'Tired'],
    lines: [
      'Slept badly again. Awake at four, thinking about the deadline.',
      'Eight hours of sleep for the first time in weeks. Everything is easier.',
      'No coffee after noon this week. Sleep is already better.',
    ],
  },
  {
    weight: () => 0.9,
    titles: ['Call with Mom', 'Sunday with Mom', 'Mom’s birthday'],
    lines: [
      'Called Mom on the walk home. She has started painting again.',
      'Lunch with Mom. She gave me her bread recipe, the one with rye.',
      'Looked through the old photos with Mom, the ones from the apartment on Elm Street.',
      'Mom sounded tired on the phone. I should visit more.',
    ],
  },
  {
    weight: (m) => (m > 9 || m < 3 ? 1.3 : 0.2),
    titles: ['Reading', 'Book club', 'Library afternoon'],
    lines: [
      'Finished the novel on the train. I did not want the last chapter to end.',
      'Book club picked a novel about a lighthouse. Half of us had not finished the last book.',
      'An afternoon at the library. Came home with three books and a fine.',
      'Read a book for an hour before sleep instead of scrolling. Better.',
    ],
  },
  {
    weight: between(8, 14, 1.8),
    titles: ['Sourdough', 'Baking day', 'Bread again'],
    lines: [
      'Fed the sourdough starter and baked two loaves of bread. The crust finally crackled.',
      'The sourdough did not rise. Too cold in the kitchen, I think.',
      'Baked bread with Mom’s recipe. The kitchen smelled like her house.',
      'Gave a loaf of bread to the neighbours. The starter is taking over the fridge.',
    ],
  },
  {
    weight: between(10, 14, 1.8),
    titles: ['Piano lesson', 'Practice'],
    lines: [
      'Piano lesson. The left hand in the Chopin is still a mess.',
      'Practised piano for twenty minutes before work. Small and regular seems to work.',
      'Played the whole Chopin prelude without stopping. Nobody heard it but me.',
      'Missed piano practice all week. The lesson was humbling.',
    ],
  },
  {
    weight: between(11.5, 14, 2.6),
    titles: ['The new apartment', 'Boxes', 'Moving day'],
    lines: [
      'Signed the lease on the new apartment. Third floor, good light in the kitchen.',
      'Boxes everywhere. Found the kettle but not the mugs.',
      'First night in the new apartment. It is very quiet without the old street.',
      'Put up shelves in the apartment. The plants like the kitchen window.',
    ],
  },
  {
    weight: between(5.6, 6.6, 6),
    titles: ['Lisbon', 'Lisbon, day two', 'Back from Lisbon'],
    lines: [
      'Landed in Lisbon. Priya met me at the airport with pastries.',
      'Walked the hills of Lisbon all day. Priya’s street has a tram that barely fits.',
      'Last evening in Lisbon. Grilled fish, the river going gold, Priya laughing.',
      'Home from Lisbon. The apartment feels small and the garden needs water.',
    ],
  },
];

/** Small seeded generator (mulberry32), so the demo is the same every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function olderEntries(now: Date): Entry[] {
  const rnd = seeded(20260);
  const pickTheme = (monthsAgo: number, not?: Theme) => {
    const pool = THEMES.filter((t) => t !== not);
    let roll = rnd() * pool.reduce((sum, t) => sum + t.weight(monthsAgo), 0);
    return pool.find((t) => (roll -= t.weight(monthsAgo)) <= 0) ?? pool[0];
  };
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const list: Entry[] = [];
  for (let daysAgo = 46, i = 0; daysAgo < 425; daysAgo += 2 + Math.floor(rnd() * 4), i++) {
    const monthsAgo = daysAgo / 30.4;
    const main = pickTheme(monthsAgo);
    const first = pick(main.lines);
    const lines = [first, pick(main.lines.filter((l) => l !== first))];
    if (rnd() < 0.45) lines.push(pick(pickTheme(monthsAgo, main).lines));
    const date = at(daysAgo, 7 + Math.floor(rnd() * 15), Math.floor(rnd() * 60), now);
    list.push({ id: `demo-old-${i}`, kind: 'journal', text: `${pick(main.titles)}\n${lines.join(' ')}`, date, createdAt: date, updatedAt: date, deleted: false, dirty: 0 });
  }
  return list;
}

export async function seedDemo(now = new Date()) {
  // Bump the key when the samples change. Re-seeding is safe: imports are last-writer-wins by id.
  const KEY = 'mindlog:demo-seeded-v3';
  try {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, '1');
  } catch {
    if (timeline.value.length) return; // storage blocked: seed once per page load
  }
  const list: Entry[] = SAMPLES.map(([d, h, m, text], i) => {
    const date = at(d, h, m, now);
    return { id: `demo-${i}`, kind: 'journal', text, date, createdAt: date, updatedAt: date, deleted: false, dirty: 0 };
  });
  IDEAS.forEach(([d, text, versions], i) => {
    const updatedAt = at(d, 10, 30 - i, now);
    const history = versions.map(([ago, t]) => {
      const savedAt = at(ago, 21, 0, now);
      return { day: dayKey(savedAt), text: t, savedAt };
    });
    const createdAt = history[0]?.savedAt ?? updatedAt;
    list.push({
      id: `demo-idea-${i}`,
      kind: 'idea',
      text,
      date: createdAt,
      createdAt,
      updatedAt,
      history: history.length ? history : undefined,
      deleted: false,
      dirty: 0,
    });
  });
  list.push(...olderEntries(now));
  await importEntries(list, { markDirty: false });
}
