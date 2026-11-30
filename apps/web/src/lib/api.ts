/**
 * Client for the PowerPlan API. Requests go to this site's own /api path (forwarded to the
 * Express server by next.config.ts), so the HTTP-only session cookie is sent automatically.
 * `{ error }` responses become an ApiError with the server's message.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'Cannot reach PowerPlan. Check your connection and try again.');
  }

  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const fallback =
      res.status >= 500
        ? 'PowerPlan is having trouble right now. Please try again.'
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, body?.error ?? fallback);
  }
  return body as T;
}

export const post = <T>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });

export type Health = { status: 'ok' | 'degraded'; db: 'up' | 'down' };
export type User = { id: string; email: string; displayName: string | null; createdAt: string };
export type Profile = {
  goal: string;
  experience: string;
  location: string;
  daysPerWeek: number;
  sessionMinutes: number;
  units: 'lb' | 'kg';
  readinessFlagged: boolean;
  readinessAnsweredAt: string | null;
};
export type Me = { user: User; profile: Profile | null };
