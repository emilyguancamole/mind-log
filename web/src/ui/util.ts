import { signal } from '@preact/signals';
import { Component, h, type FunctionComponent } from 'preact';
import type { EntryKind } from '../types';

export const sectionLabel = (kind: EntryKind) => (kind === 'idea' ? 'Ideas' : 'Journal');

/** Two-pane layout on Mac / iPad, stacked on iPhone. */
const WIDE_QUERY = '(min-width: 860px)';
const mq = typeof matchMedia === 'function' ? matchMedia(WIDE_QUERY) : null;
export const wide = signal(mq?.matches ?? false);
mq?.addEventListener('change', (e) => (wide.value = e.matches));

/** Tiny `memo` (avoids pulling in preact/compat). */
export function memo<P extends object>(C: FunctionComponent<P>): FunctionComponent<P> {
  class Memo extends Component<P> {
    shouldComponentUpdate(next: P) {
      const a = this.props as Record<string, unknown>;
      const b = next as Record<string, unknown>;
      for (const k in a) if (k !== 'children' && a[k] !== b[k]) return true;
      for (const k in b) if (!(k in a)) return true;
      return false;
    }
    render(props: P) {
      return h(C, props);
    }
  }
  return Memo as unknown as FunctionComponent<P>;
}

/**
 * iOS doesn't shrink the layout viewport when the keyboard opens. Track the *visual* viewport in CSS
 * variables so the editor ends exactly at the top of the keyboard and the caret is never hidden.
 */
export function trackVisualViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const update = () => {
    const height = vv ? vv.height : window.innerHeight;
    root.style.setProperty('--vvh', `${Math.round(height)}px`);
    root.style.setProperty('--vv-top', `${Math.round(vv?.offsetTop ?? 0)}px`);
  };
  update();
  vv?.addEventListener('resize', update);
  vv?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
}

export function isTyping(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}
