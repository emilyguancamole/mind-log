import { selectedId } from '../store';
import { ConfirmSheet } from './Confirm';
import { EditorPane } from './Editor';
import { HistorySheet } from './History';
import { ListPane } from './ListPane';
import { SettingsSheet, settingsOpen } from './Settings';
import { TopicsPane, topicsOpen } from './TopicsPane';
import { wide } from './util';

export function App() {
  const cls = ['app', wide.value ? 'is-wide' : 'is-compact', selectedId.value ? 'is-editing' : '', topicsOpen.value ? 'is-topics' : ''].join(' ');
  return (
    <div class={cls}>
      <ListPane />
      <TopicsPane />
      <EditorPane />
      {settingsOpen.value && <SettingsSheet />}
      <HistorySheet />
      <ConfirmSheet />
    </div>
  );
}
