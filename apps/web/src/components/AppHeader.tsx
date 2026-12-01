'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { post } from '@/lib/api';

export function AppHeader() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await post('/api/auth/logout');
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <header className="border-b border-line">
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4"
      >
        <Link
          href="/dashboard"
          className="text-sm font-semibold uppercase tracking-widest text-accent"
        >
          PowerPlan
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/workout" className="text-muted hover:text-foreground">
            Workout
          </Link>
          <Link href="/plans" className="text-muted hover:text-foreground">
            Plans
          </Link>
          <Link href="/library" className="text-muted hover:text-foreground">
            Library
          </Link>
          <Link href="/account" className="text-muted hover:text-foreground">
            Account
          </Link>
          <button
            type="button"
            onClick={logout}
            disabled={busy}
            className="text-muted hover:text-foreground disabled:opacity-60"
          >
            {busy ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </nav>
    </header>
  );
}
