import { describe, expect, it } from 'vitest';
import { inlineToMarkdown, linesToMarkdown, markdownToHtml, parseInline, parseLines, stripInline } from '../web/src/lib/markdown';
import { matches, summarizeText, wordCount } from '../web/src/lib/text';

const roundTrip = (t: string) => linesToMarkdown(parseLines(t));

describe('markdown', () => {
  it('renders bullets, bold and italic, and escapes HTML', () => {
    expect(markdownToHtml('- a\n* **b**\n\n*c* <x>')).toBe(
      '<ul><li>a</li><li><b>b</b></li></ul><div><br></div><div><i>c</i> &lt;x&gt;</div>',
    );
    expect(markdownToHtml('***x***')).toBe('<div><b><i>x</i></b></div>');
  });
  it('leaves stray asterisks alone', () => {
    for (const t of ['2 * 3 * 4', '**', '***', '*****', '** a **', '*a', 'a* b*', '2 *3 * 4', '-x', '']) {
      expect(parseLines(t)).toEqual([{ depth: 0, runs: t ? [{ text: t, bold: false, italic: false }] : [] }]);
    }
  });
  it('saving never changes the text', () => {
    for (const t of ['a\n\nb\n', '- a\n- \n- b', '**a *b* c**', '*a **b***', '**a*b***', '***x*** y', '**a** **b**', '** a', '*a **b* c**', '**a***b*']) {
      expect(roundTrip(t)).toBe(t);
    }
    expect(roundTrip('* a')).toBe('- a');
  });
  it('nests bullets by their indentation, relative to the one above', () => {
    expect(markdownToHtml('- a\n  - b\n    - c\n- d')).toBe(
      '<ul><li>a</li><ul><li>b</li><ul><li>c</li></ul></ul><li>d</li></ul>',
    );
    const depths = (t: string) => parseLines(t).map((l) => l.depth);
    expect(depths('- a\n    - b\n\t- c\n  - d\n - e')).toEqual([1, 2, 2, 2, 1]);
    expect(depths('  - a\n- b\ntext\n  - c')).toEqual([1, 1, 0, 1]);
    expect(roundTrip('- a\n  - b\n    - *c*\n  - d\n- e')).toBe('- a\n  - b\n    - *c*\n  - d\n- e');
    expect(stripInline('- a\n  - **b**')).toBe('- a\n  - b');
    expect(wordCount('- a\n  - b')).toBe(2);
  });
  it('moves spaces outside the markers', () => {
    const md = inlineToMarkdown([
      { text: 'bold ', bold: true, italic: false },
      { text: 'x', bold: false, italic: false },
    ]);
    expect(md).toBe('**bold** x');
    expect(parseInline(md)[0]).toEqual({ text: 'bold', bold: true, italic: false });
  });
  it('previews, search and word counts ignore the markers', () => {
    expect(stripInline('* a **b**')).toBe('- a b');
    expect(summarizeText('T\n- **a** b').preview).toBe('• a b');
    expect(matches('a **big** dog', ['big dog'])).toBe(true);
    expect(wordCount('- one\n- **two**')).toBe(2);
  });
});
