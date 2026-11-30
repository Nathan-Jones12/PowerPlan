/** Announced by screen readers as soon as it appears. */
export function FormError({ message }: { message: string | null }) {
  return (
    <p
      role="alert"
      aria-live="assertive"
      className={message ? 'rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger' : 'sr-only'}
    >
      {message ?? ''}
    </p>
  );
}
