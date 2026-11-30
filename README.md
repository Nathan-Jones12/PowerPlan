# PowerPlan

Build-your-own fitness plan web app. The user builds the plan; PowerPlan filters a tagged exercise
library by goal, place, equipment and physical limitations, suggests swaps and checks the plan.

> PowerPlan gives general fitness guidance, not medical advice.

## Stack

| Part | Tech |
| --- | --- |
| `apps/web` | Next.js + TypeScript + Tailwind |
| `apps/api` | Node.js + Express + TypeScript, Zod, node-postgres |
| `db` | PostgreSQL schema + migrations, local Postgres launcher, seed scripts |
| Tests | Vitest + Supertest |

## Getting started (local)

Requires Node 22+. No Docker needed.

```bash
npm install

# Terminal 1: start a local Postgres (first run downloads it, creates the
# powerplan + powerplan_test databases and applies migrations)
npm run db:start

# Terminal 2: API on http://localhost:4000
npm run dev:api

# Terminal 3: web on http://localhost:3000
npm run dev:web
```

Copy each `.env.example` to `.env` first (`apps/api`, `apps/web`, `db`).
If you prefer Docker, `docker compose up` gives the same Postgres on port 5432.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run db:start` | Run local Postgres and apply migrations |
| `npm run db:migrate` | Apply new migrations to `DATABASE_URL` |
| `npm run db:seed` | Load the exercise library + limitation tags (safe to re-run) |
| `npm run db:reset` | Drop and rebuild the local database (refuses hosted DBs) |
| `npm run lint` / `typecheck` / `test` / `build` | Run across all workspaces |

Database changes go in a new numbered file in `db/migrations/` (e.g. `003_add_x.sql`);
never edit a migration that has already been applied in production.

## Deployment

| Piece | Host | Env vars |
| --- | --- | --- |
| Web | Vercel (root directory `apps/web`) | `API_ORIGIN` (the Render URL; `/api/*` is forwarded there) |
| API | Render web service (`render.yaml`) | `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN` (the Vercel URL), `TRUST_PROXY=2` |
| Database | Neon | — |

The API health check is `GET /api/health`. Never commit secrets; they live in each host's settings
and in local `.env` files, which are git-ignored.

## Credits

Limitation tags: see [`db/tags/README.md`](db/tags/README.md).

Exercise data: [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (public domain).
