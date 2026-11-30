import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'pp_session';

// Pages that need a signed-in user. The API still checks the session on every request;
// this only saves a flash of a page that would immediately fail.
const PROTECTED = [
  '/dashboard',
  '/account',
  '/onboarding',
  '/plans',
  '/library',
  '/workout',
  '/progress',
];
const AUTH_PAGES = ['/login', '/signup'];

const matches = (path: string, list: string[]) =>
  list.some((p) => path === p || path.startsWith(`${p}/`));

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (!hasSession && matches(pathname, PROTECTED)) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  if (hasSession && matches(pathname, AUTH_PAGES)) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Skip the API, Next internals and any file with an extension (images, robots.txt, ...).
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
