import type { MetadataRoute } from 'next';

// Web app manifest: lets phones and desktops install PowerPlan to the home screen.
// Served at /manifest.webmanifest, and Next adds the <link rel="manifest"> tag itself.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'PowerPlan',
    short_name: 'PowerPlan',
    description: 'Build your own workout plan, run your workouts and track your progress.',
    // Signed-out users are sent on to /login by proxy.ts.
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#111113',
    theme_color: '#111113',
    categories: ['health', 'fitness', 'sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
