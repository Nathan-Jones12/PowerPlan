import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-16">
      <Link href="/" className="text-sm font-semibold uppercase tracking-widest text-accent">
        PowerPlan
      </Link>
      {children}
    </main>
  );
}
