'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

/**
 * A modal built on the native <dialog>: the browser traps focus, Escape closes it, and focus
 * returns to the button that opened it.
 */
export function Dialog({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      // Only the body scrolls: the dialog itself must never overflow (its 1px border used to
      // make it 2px too tall, which added a second scrollbar).
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-line bg-background p-0 text-foreground outline-none backdrop:bg-black/50"
    >
      <div className="flex max-h-[calc(90dvh-2px)] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-muted transition hover:bg-accent/15 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            Close
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{open && children}</div>
      </div>
    </dialog>
  );
}
