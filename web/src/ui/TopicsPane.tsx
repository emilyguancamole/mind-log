import { signal } from '@preact/signals';
import type { FunctionComponent } from 'preact';
import { closeEditor } from './actions';

/**
 * The Topics screen: a map of what the journal is about. This file is only the door. The view itself
 * (analysis, layout, drawing) is loaded the first time it is opened, so it costs nothing at launch.
 */
export const topicsOpen = signal(false);
/** Key of the topic whose details are showing. */
export const selectedTopic = signal<string | null>(null);
/** The sheet listing custom topics and excluded words. */
export const manageTopicsOpen = signal(false);

/** Stays true through the slide-out, so the pane does not go blank while it leaves. */
const mounted = signal(false);
const View = signal<FunctionComponent | null>(null);
const SLIDE_MS = 360;

export function openTopics() {
  closeEditor();
  topicsOpen.value = true;
  mounted.value = true;
  if (!View.value) {
    import('./TopicsView').then(
      (m) => (View.value = m.TopicsView),
      (err) => {
        console.error('Could not load Topics', err);
        closeTopics();
      },
    );
  }
}

export function closeTopics() {
  topicsOpen.value = false;
  selectedTopic.value = null;
  manageTopicsOpen.value = false;
  setTimeout(() => {
    if (!topicsOpen.value) mounted.value = false;
  }, SLIDE_MS);
}

export function TopicsPane() {
  const Content = View.value;
  return (
    <section class="topics-pane" aria-label="Topics" aria-hidden={!topicsOpen.value}>
      {mounted.value && Content && <Content />}
    </section>
  );
}
