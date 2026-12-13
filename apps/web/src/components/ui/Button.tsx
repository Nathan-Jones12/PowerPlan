import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger';
const styles: Record<Variant, string> = {
  primary:
    'bg-accent text-on-accent enabled:hover:brightness-110 enabled:hover:shadow-md enabled:hover:shadow-accent/30',
  secondary:
    'border border-line enabled:hover:border-accent enabled:hover:bg-accent/10 enabled:hover:text-accent',
  danger:
    'bg-danger text-on-accent enabled:hover:brightness-110 enabled:hover:shadow-md enabled:hover:shadow-danger/30',
};

export function Button({
  variant = 'primary',
  busy,
  children,
  className = '',
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      className={`inline-flex h-11 items-center justify-center rounded-lg px-5 font-display text-lg font-bold uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}
