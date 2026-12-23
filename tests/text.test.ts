import { describe, expect, it } from 'vitest';
import {
  bodyAfterTitle,
  highlightParts,
  joinTitle,
  matches,
  searchTerms,
  snippet,
  splitTitle,
  summarizeText,
  wordCount,
} from '../web/src/lib/text';

describe('title/body split', () => {
  it('round-trips through the two editor fields', () => {
    for (const text of ['', 'one line', 'Title\nbody', '\nbody only', 'Title\n\nspaced body', 'a\nb\nc']) {
      const { title, body } = splitTitle(text);
      expect(joinTitle(title, body)).toBe(text);
    }
  });
});

describe('summarizeText', () => {
  it('uses the first non-empty line as the title', () => {
    expect(summarizeText('\n\n# Morning\nCoffee   and\n\nsun')).toEqual({ title: 'Morning', preview: 'Coffee and sun' });
  });
  it('turns list markers into bullets in the preview', () => {
    expect(summarizeText('Ideas\n- one\n* two\n1. three').preview).toBe('• one • two • three');
  });
  it('handles empty text', () => {
    expect(summarizeText('   \n ')).toEqual({ title: '', preview: '' });
  });
  it('clips long titles', () => {
    expect(summarizeText('x'.repeat(300)).title.length).toBe(120);
  });
});

describe('search helpers', () => {
  it('requires every term (AND), case-insensitively', () => {
    const terms = searchTerms('  River  MOM ');
    expect(terms).toEqual(['river', 'mom']);
    expect(matches('Took the river path. Talked to Mom.', terms)).toBe(true);
    expect(matches('Took the river path.', terms)).toBe(false);
  });
  it('highlights matches without losing text', () => {
    const parts = highlightParts('Coffee, then more coffee', ['coffee']);
    expect(parts.map((p) => p.text).join('')).toBe('Coffee, then more coffee');
    expect(parts.filter((p) => p.hit).length).toBe(2);
  });
  it('escapes regex characters in terms', () => {
    expect(highlightParts('a+b (c)', ['+b', '(c)']).filter((p) => p.hit).length).toBe(2);
  });
  it('builds a snippet around a late match', () => {
    const text = 'word '.repeat(50) + 'needle here';
    expect(snippet(text, ['needle']).startsWith('…')).toBe(true);
    expect(snippet(text, ['needle'])).toContain('needle');
  });
  it('bodyAfterTitle skips the title line', () => {
    expect(bodyAfterTitle('\nTitle\nBody text')).toBe('Body text');
    expect(bodyAfterTitle('Only title')).toBe('');
  });
});

it('counts words', () => {
  expect(wordCount('')).toBe(0);
  expect(wordCount('  one two\nthree ')).toBe(3);
});

describe('highlightWords', () => {
  it('matches whole words only, in any case', async () => {
    const { highlightWords } = await import('../web/src/lib/text');
    const hits = (text: string, words: string[]) => highlightWords(text, words).filter((p) => p.hit).map((p) => p.text);
    expect(hits('Run, then brunch. Running late; run!', ['run', 'running'])).toEqual(['Run', 'Running', 'run']);
    expect(hits('olive oil', ['olive', 'oil'])).toEqual(['olive', 'oil']);
    expect(highlightWords('nothing here', ['run'])).toEqual([{ text: 'nothing here', hit: false }]);
    expect(highlightWords('a (b) c', ['(b)']).some((p) => p.hit)).toBe(true);
  });
});
