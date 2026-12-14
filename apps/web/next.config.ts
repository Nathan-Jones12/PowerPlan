import type { NextConfig } from 'next';

// The browser only ever calls this site's own /api path, which keeps the session cookie
// first-party (cross-site cookies are blocked by Safari and others).
// - On Vercel: vercel.json routes /api/* to the `api` service before Next.js sees it.
// - Locally (`npm run dev:web`): the rewrite below forwards /api/* to the Express server.
//   (`vercel dev` also works and uses the vercel.json routing instead.)
const API_ORIGIN = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/$/, '');

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The image optimizer route (/_next/image) returns 404 behind the vercel.json services
  // routing, which broke the header logo. Serve images as-is instead.
  images: { unoptimized: true },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async rewrites() {
    if (process.env.VERCEL) return [];
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
};

export default nextConfig;
