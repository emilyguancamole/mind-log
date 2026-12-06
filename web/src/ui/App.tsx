import { selectedId } from '../store';
import { ConfirmSheet } from './Confirm';
import { EditorPane } from './Editor';
import { HistorySheet } from './History';
import { ListPane } from './ListPane';
import { SettingsSheet, settingsOpen } from './Settings';
import { wide } from './util';

export function App() {
  const cls = ['app', wide.value ? 'is-wide' : 'is-compact', selectedId.value ? 'is-editing' : ''].join(' ');
  return (
    <div class={cls}>
      <ListPane />
      <EditorPane />
      {settingsOpen.value && <SettingsSheet />}
      <HistorySheet />
      <ConfirmSheet />
    </div>
  );
}
