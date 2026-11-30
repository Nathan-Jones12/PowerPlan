/** Only allow same-site relative paths as post-login redirects (blocks open redirects). */
export function safeNext(next: string | null | undefined, fallback = '/dashboard'): string {
  // "//evil.com" and "/\evil.com" are treated by browsers as links to another site.
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback;
  }
  return next;
}
