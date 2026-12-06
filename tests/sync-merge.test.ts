import { describe, expect, it } from 'vitest';
import { fromWire, mergeRemote, toWire } from '../web/src/sync-merge';
import type { Entry } from '../web/src/types';

const entry = (id: string, updatedAt: number, text = id, dirty: 0 | 1 = 0): Entry => ({
  id,
  kind: 'journal',
  text,
  date: 1000,
  createdAt: 1000,
  updatedAt,
  deleted: false,
  dirty,
});
const map = (...es: Entry[]) => new Map(es.map((e) => [e.id, e]));

describe('wire format', () => {
  it('round-trips an entry', () => {
    const e = entry('a', 5, 'hello\nworld');
    expect(fromWire(toWire(e))).toEqual({ ...e, history: undefined });
  });
  it('strips text from tombstones', () => {
    const w = toWire({ ...entry('a', 5, 'secret'), deleted: true });
    expect(w.payload).toBe('');
    expect(fromWire(w)).toMatchObject({ id: 'a', deleted: true, text: '' });
  });
  it('ignores corrupt payloads', () => {
    expect(fromWire({ id: 'x', updatedAt: 1, deleted: false, payload: '{nope' })).toBeNull();
  });
});

describe('mergeRemote (last writer wins)', () => {
  it('adds entries we have never seen', () => {
    const out = mergeRemote(map(), [toWire(entry('a', 10))], new Map());
    expect(out).toEqual([{ ...entry('a', 10), history: undefined }]);
  });
  it('takes a newer remote version', () => {
    const out = mergeRemote(map(entry('a', 10, 'old')), [toWire(entry('a', 20, 'new'))], new Map());
    expect(out[0].text).toBe('new');
  });
  it('keeps a newer local edit (it stays dirty and is pushed next round)', () => {
    const out = mergeRemote(map(entry('a', 30, 'mine', 1)), [toWire(entry('a', 20, 'theirs'))], new Map());
    expect(out).toEqual([]);
  });
  it('marks pushed entries clean once the server echoes them', () => {
    const local = entry('a', 10, 'x', 1);
    const out = mergeRemote(map(local), [toWire(local)], new Map([['a', 10]]));
    expect(out).toEqual([{ ...local, dirty: 0 }]);
  });
  it('keeps an entry dirty if it was edited while the request was in flight', () => {
    const editedSince = entry('a', 15, 'typed more', 1);
    const out = mergeRemote(map(editedSince), [], new Map([['a', 10]]));
    expect(out).toEqual([]);
  });
  it('applies remote deletions', () => {
    const out = mergeRemote(map(entry('a', 10)), [toWire({ ...entry('a', 20), deleted: true })], new Map());
    expect(out[0]).toMatchObject({ id: 'a', deleted: true });
  });
});
