'use client';

import { useEffect } from 'react';

// Registers /sw.js (in public/) so PowerPlan can be installed and shows an offline page
// when there's no connection. Skipped in `next dev` so caching never gets in the way.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((err) => console.warn('Service worker registration failed', err));
  }, []);
  return null;
}
