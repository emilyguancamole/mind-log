import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';

/** In-app confirmation (an iOS-style action sheet). Native confirm() looks foreign in a Home Screen app. */
interface Pending {
  message: string;
  action: string;
  resolve: (ok: boolean) => void;
}
const pending = signal<Pending | null>(null);
export const isConfirmOpen = () => pending.value !== null;

export function askConfirm(message: string, action: string): Promise<boolean> {
  pending.value?.resolve(false);
  return new Promise((resolve) => (pending.value = { message, action, resolve }));
}

export function ConfirmSheet() {
  const p = pending.value;
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!p) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [p]);
  if (!p) return null;
  function done(ok: boolean) {
    pending.value = null;
    p!.resolve(ok);
  }
  return (
    <div class="sheet-backdrop confirm-backdrop" onClick={(e) => e.target === e.currentTarget && done(false)}>
      <div class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-msg">
        <div class="confirm-card">
          <p id="confirm-msg">{p.message}</p>
          <button class="confirm-action" onClick={() => done(true)}>
            {p.action}
          </button>
        </div>
        <button class="confirm-cancel" ref={cancelRef} onClick={() => done(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
