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

export async function seedDemo(now = new Date()) {
  // Bump the key when the samples change. Re-seeding is safe: imports are last-writer-wins by id.
  const KEY = 'mindlog:demo-seeded-v2';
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
  await importEntries(list, { markDirty: false });
}
