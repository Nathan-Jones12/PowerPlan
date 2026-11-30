import Link from 'next/link';
import { ApiStatus } from '@/components/ApiStatus';
import { Disclaimer } from '@/components/Disclaimer';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-4 py-24 sm:px-8">
      <p className="text-sm font-semibold uppercase tracking-widest text-accent">PowerPlan</p>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        Build your own workout plan, with guidance at every step.
      </h1>
      <p className="max-w-xl text-lg text-muted">
        Pick your goal, where you train, your equipment and any limitations. PowerPlan narrows the
        exercise library to what fits, suggests easier swaps and checks your plan for problems.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/signup"
          className="inline-flex h-11 items-center rounded-lg bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          Get started
        </Link>
        <Link
          href="/login"
          className="inline-flex h-11 items-center rounded-lg border border-line px-5 text-sm font-semibold hover:bg-foreground/5"
        >
          Log in
        </Link>
      </div>
      <ApiStatus />
      <Disclaimer className="border-t border-line pt-6" />
    </main>
  );
}
