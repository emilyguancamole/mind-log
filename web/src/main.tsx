import { render } from 'preact';
import './styles.css';
import { seedDemo } from './demo';
import { applyAppearance } from './settings';
import { bootFromSnapshot, loadFromDb, query, selectedId, writeSnapshot } from './store';
import { DEMO, startSync, syncNow } from './sync';
import { newEntry } from './ui/actions';
import { App } from './ui/App';
import { flushEditor } from './ui/editor-state';
import { settingsOpen } from './ui/Settings';
import { topicsOpen } from './ui/TopicsPane';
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
  // A new deploy's service worker takes over while the old code is still on screen: reload to show it, but
  // never under someone who is writing. If busy, try again whenever the app goes to the background.
  let controlled = !!navigator.serviceWorker.controller;
  let updateReady = false;
  const idle = () => !selectedId.value && !settingsOpen.value && !topicsOpen.value && !query.value;
  const reloadIfIdle = async () => {
    if (!updateReady || !idle()) return;
    await loadFromDb(); // queues behind any entry writes still in flight, so they are on disk before we leave
    if (idle()) location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updateReady = controlled; // the very first install also fires this, but the page is already current
    controlled = true;
    reloadIfIdle().catch((err) => console.warn('Could not reload into the new version', err));
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    reloadIfIdle().catch((err) => console.warn('Could not reload into the new version', err));
  });
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker registration failed', err));
}
