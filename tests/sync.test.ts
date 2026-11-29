import { signal } from '@preact/signals';
import { expect, it, vi } from 'vitest';
import type { Entry } from '../web/src/types';

const entries = signal(new Map<string, Entry>());

vi.mock('../web/src/db', () => ({ getMeta: async () => 0, setMeta: async () => {} }));
vi.mock('../web/src/settings', () => ({ settings: { value: { syncToken: 't', syncUrl: 'http://x' } } }));
vi.mock('../web/src/store', () => ({
  entries,
  loaded: { value: true },
  isDraft: () => false,
  onLocalChange: () => {},
  applyRemote: async (changed: Entry[]) => {
    const next = new Map(entries.value);
    for (const e of changed) next.set(e.id, e);
    entries.value = next;
  },
}));

it('pushes a large import in batches under the server limit', async () => {
  const dirty = Array.from({ length: 1200 }, (_, i): Entry => ({
    id: `e${i}`, text: 'x', date: 1, createdAt: 1, updatedAt: 1, deleted: false, dirty: 1,
  }));
  entries.value = new Map(dirty.map((e) => [e.id, e]));

  const sizes: number[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const { changes } = JSON.parse(init.body as string);
    sizes.push(changes.length);
    if (changes.length > 500) return new Response('{}', { status: 413 });
    return new Response(JSON.stringify({ cursor: 0, more: false, changes: [] }));
  });

  const { syncNow, syncStatus } = await import('../web/src/sync');
  await syncNow();

  expect(syncStatus.value).toBe('idle');
  expect(sizes).toEqual([200, 200, 200, 200, 200, 200]);
  expect([...entries.value.values()].every((e) => !e.dirty)).toBe(true);
});
