import { fullDate, timeOfDay } from './lib/dates';
import { parseImport, toExport, toMarkdown } from './lib/importers';
import { ideas, importEntries, timeline } from './store';

/** On iOS the share sheet is the natural way to save a file ("Save to Files", AirDrop…). */
async function shareOrDownload(filename: string, type: string, content: string) {
  const file = new File([content], filename, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

export function exportJson() {
  const data = toExport([...timeline.value, ...ideas.value]);
  return shareOrDownload(`mind-log-${stamp()}.json`, 'application/json', JSON.stringify(data, null, 2));
}

export function exportMarkdown() {
  const journal = toMarkdown(timeline.value, (t) => `${fullDate(t)}, ${timeOfDay(t)}`);
  const notes = toMarkdown(ideas.value, (t) => `Idea · started ${fullDate(t)}`);
  const md = `# Mind Log\n\n${journal}` + (notes ? `\n\n# Ideas\n\n${notes}` : '');
  return shareOrDownload(`mind-log-${stamp()}.md`, 'text/markdown', md);
}

export async function importFile(file: File): Promise<number> {
  const list = parseImport(await file.text());
  return importEntries(list);
}
