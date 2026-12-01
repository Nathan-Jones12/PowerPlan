'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';

type Props = {
  /** When the rest ends (ms since epoch). Using a deadline keeps it right if the tab sleeps. */
  endsAt: number;
  onAdd: (seconds: number) => void;
  onDone: () => void;
};

/**
 * Counts down the rest after a set. Screen readers hear "Rest started" and "Rest over", not
 * every second. The phone vibrates at the end where the browser supports it.
 */
export function RestTimer({ endsAt, onAdd, onDone }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const over = left === 0;
  useEffect(() => {
    if (!over) return;
    try {
      navigator.vibrate?.(300);
    } catch {
      // not supported
    }
  }, [over]);

  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');

  return (
    <section
      aria-label="Rest timer"
      className={`flex flex-wrap items-center gap-4 rounded-xl border p-4 ${over ? 'border-accent bg-accent/10' : 'border-line bg-foreground/5'}`}
    >
      <div className="flex-1">
        <p className="text-sm font-medium text-muted">{over ? 'Rest over' : 'Rest'}</p>
        <p className="text-4xl font-bold tabular-nums" aria-hidden>
          {m}:{s}
        </p>
        <p className="sr-only" aria-live="assertive">
          {over ? 'Rest over. Start your next set.' : 'Rest started.'}
        </p>
      </div>
      {!over && (
        <Button variant="secondary" onClick={() => onAdd(15)} aria-label="Add 15 seconds of rest">
          +15 s
        </Button>
      )}
      <Button variant={over ? 'primary' : 'secondary'} onClick={onDone}>
        {over ? 'Next set' : 'Skip rest'}
      </Button>
    </section>
  );
}
