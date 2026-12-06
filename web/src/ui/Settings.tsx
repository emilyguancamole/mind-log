import { signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { relativeTime } from '../lib/dates';
import { ImportError } from '../lib/importers';
import { exportJson, exportMarkdown, importFile } from '../io';
import { settings, updateSettings } from '../settings';
import { eraseLocalData, ideas, timeline } from '../store';
import { DEMO, lastSyncedAt, resetSyncCursor, syncError, syncNow, syncStatus } from '../sync';
import type { Accent, EntryFont, Theme } from '../types';

const ACCENTS: Array<[Accent, string]> = [
  ['ink', 'Ink'],
  ['terracotta', 'Terracotta'],
  ['sage', 'Sage'],
  ['plum', 'Plum'],
  ['graphite', 'Graphite'],
];
import { askConfirm } from './Confirm';
import { IconClose } from './icons';

export const settingsOpen = signal<false | 'top' | 'sync'>(false);
export function openSettings(section: 'top' | 'sync' = 'top') {
  settingsOpen.value = section;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={value === v} class={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function SettingsSheet() {
  const s = settings.value;
  const sheetRef = useRef<HTMLDivElement>(null);
  const syncRef = useRef<HTMLElement>(null);
  const notice = useSignal('');
  const token = useSignal(s.syncToken);
  const url = useSignal(s.syncUrl);
  const close = () => (settingsOpen.value = false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    if (settingsOpen.value === 'sync') syncRef.current?.scrollIntoView({ block: 'start' });
    sheetRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const saveSync = async () => {
    const serverChanged = url.value.trim() !== s.syncUrl;
    updateSettings({ syncToken: token.value.trim(), syncUrl: url.value.trim() });
    if (serverChanged) await resetSyncCursor();
    await syncNow();
  };

  const onImport = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const n = await importFile(file);
      notice.value = n ? `Imported ${n} ${n === 1 ? 'entry' : 'entries'}.` : 'Nothing new to import.';
    } catch (err) {
      notice.value = err instanceof ImportError ? err.message : 'Import failed.';
    }
  };

  const status = syncStatus.value;
  const statusText =
    status === 'off'
      ? 'Not set up — entries are saved on this device only.'
      : status === 'syncing'
        ? 'Syncing…'
        : status === 'idle'
          ? `Up to date${lastSyncedAt.value ? ` · ${relativeTime(lastSyncedAt.value)}` : ''}`
          : status === 'offline'
            ? 'Offline — will sync when you reconnect.'
            : status === 'unauthorized'
              ? 'That token was rejected by the server.'
              : `Couldn't sync: ${syncError.value}`;

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1} ref={sheetRef}>
        <header class="sheet-bar">
          <h2>Settings</h2>
          <button class="icon-btn" aria-label="Close settings" onClick={close}>
            <IconClose />
          </button>
        </header>
        <div class="sheet-scroll">
          <section class="group">
            <h3>Appearance</h3>
            <div class="field">
              <span>Theme</span>
              <Segmented<Theme>
                label="Theme"
                value={s.theme}
                onChange={(theme) => updateSettings({ theme })}
                options={[
                  ['system', 'Auto'],
                  ['light', 'Light'],
                  ['dark', 'Dark'],
                ]}
              />
            </div>
            <div class="field">
              <span>Colour</span>
              <div class="swatches" role="radiogroup" aria-label="Accent colour">
                {ACCENTS.map(([value, name]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={s.accent === value}
                    aria-label={name}
                    title={name}
                    class={'swatch' + (s.accent === value ? ' on' : '')}
                    data-accent={value}
                    onClick={() => updateSettings({ accent: value })}
                  />
                ))}
              </div>
            </div>
            <div class="field">
              <span>Entry text</span>
              <Segmented<EntryFont>
                label="Entry font"
                value={s.font}
                onChange={(font) => updateSettings({ font })}
                options={[
                  ['serif', 'Serif'],
                  ['sans', 'Sans'],
                ]}
              />
            </div>
          </section>

          <section class="group" ref={syncRef}>
            <h3>Sync</h3>
            {DEMO ? (
              <p class="hint">
                This is the demo build, so sync is turned off and entries stay in this browser. Deploy your own copy
                to Cloudflare's free tier (see the README) to sync your iPhone and Macs.
              </p>
            ) : (
              <>
                <p class={`sync-status sync-${status}`}>{statusText}</p>
                <label class="field stacked">
                  <span>Sync token</span>
                  <input
                    type="password"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck={false}
                    placeholder="Paste the token you set with wrangler"
                    value={token.value}
                    onInput={(e) => (token.value = (e.currentTarget as HTMLInputElement).value)}
                  />
                </label>
                <label class="field stacked">
                  <span>Server</span>
                  <input
                    type="url"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck={false}
                    placeholder="Same as this app (leave blank)"
                    value={url.value}
                    onInput={(e) => (url.value = (e.currentTarget as HTMLInputElement).value)}
                  />
                </label>
                <div class="btn-row">
                  <button class="pill-btn primary" onClick={saveSync}>
                    {s.syncToken ? 'Save & sync now' : 'Turn on sync'}
                  </button>
                </div>
                <p class="hint">
                  Tip: copy the token on your Mac and paste it here on your iPhone — Universal Clipboard makes pairing
                  a new device a five-second job.
                </p>
              </>
            )}
          </section>

          <section class="group">
            <h3>Your data</h3>
            <p class="hint">
              {timeline.value.length} journal {timeline.value.length === 1 ? 'entry' : 'entries'},{' '}
              {ideas.value.length} {ideas.value.length === 1 ? 'idea' : 'ideas'}. Everything is stored on
              this device first, so the app works offline and opens instantly.
            </p>
            <div class="btn-row">
              {!DEMO && (
                <>
                  <button class="pill-btn" onClick={() => void exportJson()}>
                    Export JSON
                  </button>
                  <button class="pill-btn" onClick={() => void exportMarkdown()}>
                    Export Markdown
                  </button>
                </>
              )}
              <label class="pill-btn">
                Import…
                <input type="file" accept=".json,application/json" hidden onChange={onImport} />
              </label>
            </div>
            <p class="hint">Import accepts a Mind Log export or Day One's JSON export (unzip it and pick Journal.json).</p>
            {notice.value && (
              <p class="notice" role="status">
                {notice.value}
              </p>
            )}
            <div class="btn-row">
              <button
                class="pill-btn danger"
                onClick={async () => {
                  const msg = DEMO
                    ? 'Erase all entries in this demo?'
                    : 'Erase all entries stored on this device? Entries that already synced stay on your server.';
                  if (await askConfirm(msg, 'Erase This Device')) {
                    await eraseLocalData();
                    await resetSyncCursor();
                    notice.value = 'Local data erased.';
                  }
                }}
              >
                Erase this device
              </button>
            </div>
          </section>

          <p class="about">Mind Log · prototype v0.1</p>
        </div>
      </div>
    </div>
  );
}
