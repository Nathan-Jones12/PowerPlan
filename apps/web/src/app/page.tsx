import { ApiStatus } from '@/components/ApiStatus';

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
      <ApiStatus />
      <p className="border-t border-line pt-6 text-xs text-muted">
        PowerPlan gives general fitness guidance, not medical advice. Check with a doctor before
        starting a new exercise program.
      </p>
    </main>
  );
}
