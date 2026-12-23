import { describe, expect, it } from 'vitest';
import { inlineToMarkdown, linesToMarkdown, markdownToHtml, parseInline, parseLine, stripInline } from '../web/src/lib/markdown';
import { matches, summarizeText, wordCount } from '../web/src/lib/text';

const roundTrip = (t: string) => linesToMarkdown(t.split('\n').map(parseLine));

describe('markdown', () => {
  it('renders bullets, bold and italic, and escapes HTML', () => {
    expect(markdownToHtml('- a\n* **b**\n\n*c* <x>')).toBe(
      '<ul><li>a</li><li><b>b</b></li></ul><div><br></div><div><i>c</i> &lt;x&gt;</div>',
    );
    expect(markdownToHtml('***x***')).toBe('<div><b><i>x</i></b></div>');
  });
  it('leaves stray asterisks alone', () => {
    for (const t of ['2 * 3 * 4', '**', '***', '*****', '** a **', '*a', 'a* b*', '2 *3 * 4', '  - nested', '-x', '']) {
      expect(parseLine(t)).toEqual({ bullet: false, runs: t ? [{ text: t, bold: false, italic: false }] : [] });
    }
  });
  it('saving never changes the text', () => {
    for (const t of ['a\n\nb\n', '- a\n- \n- b', '**a *b* c**', '*a **b***', '**a*b***', '***x*** y', '**a** **b**', '** a', '*a **b* c**', '**a***b*']) {
      expect(roundTrip(t)).toBe(t);
    }
    expect(roundTrip('* a')).toBe('- a');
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
