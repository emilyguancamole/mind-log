import { render } from 'preact';
import './styles.css';
import { seedDemo } from './demo';
import { applyAppearance } from './settings';
import { bootFromSnapshot, loadFromDb, writeSnapshot } from './store';
import { DEMO, startSync, syncNow } from './sync';
import { newEntry } from './ui/actions';
import { App } from './ui/App';
import { flushEditor } from './ui/editor-state';
import { installShortcuts } from './ui/shortcuts';
import { trackVisualViewport } from './ui/util';

/*
 * Launch order is tuned for "open the app and the list is already there":
 *   1. apply theme (sync, from localStorage)      2. render the snapshot of recent entries (sync)
 *   3. read IndexedDB in the background           4. start sync
 */
applyAppearance();
trackVisualViewport();
bootFromSnapshot();
render(<App />, document.getElementById('app')!);
performance.mark('mindlog:first-render');
installShortcuts();

loadFromDb()
  .then(async () => {
    if (DEMO) await seedDemo();
    startSync();
    // mind-log.example/#new opens straight into a new entry (handy for a Mac keyboard shortcut / bookmark).
    if (location.hash === '#new') {
      history.replaceState(null, '', location.pathname + location.search);
      newEntry();
    }
  })
  .catch((err) => console.error('Failed to load entries', err));

// iOS can suspend a backgrounded app at any moment: save the editor and push changes the instant we're hidden.
const saveNow = () => {
  flushEditor();
  writeSnapshot();
  void syncNow({ keepalive: true });
};
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow());
window.addEventListener('pagehide', saveNow);

if ('serviceWorker' in navigator && import.meta.env.PROD && !DEMO) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker registration failed', err));
}
