import { signal } from '@preact/signals';
import type { Settings } from './types';

/** Settings live in localStorage so they can be read synchronously before first paint (no theme flash). */
const KEY = 'mindlog:settings';
const defaults: Settings = { theme: 'system', font: 'serif', accent: 'ink', syncUrl: '', syncToken: '', hiddenTopics: [] };

function load(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...defaults };
  }
}

export const settings = signal<Settings>(load());

export function updateSettings(patch: Partial<Settings>) {
  settings.value = { ...settings.value, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.value));
  } catch {
    /* ignore */
  }
  applyAppearance();
}

export function applyAppearance() {
  const root = document.documentElement;
  const s = settings.value;
  if (s.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  root.dataset.font = s.font;
  root.dataset.accent = s.accent;
  // Keep the browser/status-bar tint in step with the page background.
  requestAnimationFrame(() => {
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (!bg) return;
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = bg;
  });
}
