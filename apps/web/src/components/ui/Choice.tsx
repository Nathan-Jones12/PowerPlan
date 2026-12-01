import type { ReactNode } from 'react';

const card =
  'flex flex-col gap-3 rounded-xl border border-line p-4 transition hover:border-foreground/30 has-[:checked]:border-accent has-[:checked]:bg-accent/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40';

type ChoiceProps = {
  type: 'radio' | 'checkbox';
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
};

/** A large tappable radio / checkbox card built on a real input, so keyboard and screen readers work. */
export function Choice({ type, name, checked, onChange, label, hint, children }: ChoiceProps) {
  return (
    <div className={card}>
      <label className="flex cursor-pointer gap-3">
        <input
          type={type}
          name={name}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-accent focus-visible:outline-none"
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{label}</span>
          {hint && <span className="text-sm text-muted">{hint}</span>}
        </span>
      </label>
      {children}
    </div>
  );
}

type PillsProps<T extends string | number> = {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
};

/** A compact single-choice row (days per week, minutes, units, yes / no). */
export function Pills<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: PillsProps<T>) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={String(o.value)}
            className="flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-line px-4 text-sm font-medium transition hover:border-foreground/30 has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-on-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
