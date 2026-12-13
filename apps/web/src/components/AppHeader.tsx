'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { post } from '@/lib/api';

const NAV_LINKS = [
  { href: '/workout', label: 'Workout' },
  { href: '/plans', label: 'Plans' },
  { href: '/library', label: 'Library' },
  { href: '/account', label: 'Account' },
];

const TAB_BASE =
  'rounded-lg border-2 px-4 py-1.5 font-display text-lg font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const TAB_IDLE =
  'border-foreground/25 text-foreground hover:border-accent hover:bg-accent/15 hover:text-accent';
const TAB_ACTIVE = 'border-accent bg-accent/15 text-accent';

export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();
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
        className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-8 py-2"
      >
        <Link
          href="/dashboard"
          className="shrink-0 rounded-full transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Image src="/logo.png" alt="PowerPlan" width={64} height={64} loading="eager" />
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {NAV_LINKS.map(({ href, label }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`${TAB_BASE} ${active ? TAB_ACTIVE : TAB_IDLE}`}
              >
                {label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={logout}
            disabled={busy}
            className={`${TAB_BASE} ${TAB_IDLE} disabled:opacity-60 disabled:hover:bg-transparent`}
          >
            {busy ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </nav>
    </header>
  );
}
