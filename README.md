# PowerPlan

Build-your-own fitness plan web app. The user builds the plan; PowerPlan filters a tagged exercise
library by goal, place, equipment and physical limitations, suggests swaps and checks the plan.

> PowerPlan gives general fitness guidance, not medical advice.

## Stack

| Part       | Tech                                                                  |
| ---------- | --------------------------------------------------------------------- |
| `apps/web` | Next.js + TypeScript + Tailwind                                       |
| `apps/api` | Node.js + Express + TypeScript, Zod, node-postgres                    |
| `db`       | PostgreSQL schema + migrations, local Postgres launcher, seed scripts |
| Tests      | Vitest + Supertest                                                    |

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

| Command                                         | What it does                                                 |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `npm run db:start`                              | Run local Postgres and apply migrations                      |
| `npm run db:migrate`                            | Apply new migrations to `DATABASE_URL`                       |
| `npm run db:seed`                               | Load the exercise library + limitation tags (safe to re-run) |
| `npm run db:reset`                              | Drop and rebuild the local database (refuses hosted DBs)     |
| `npm run lint` / `typecheck` / `test` / `build` | Run across all workspaces                                    |

Database changes go in a new numbered file in `db/migrations/` (e.g. `003_add_x.sql`);
never edit a migration that has already been applied in production.

## Deployment

Web and API deploy together as **one Vercel project with two services** (see `vercel.json`), so
the site and the API share one domain and the session cookie stays first-party:

| Service                                                              | Root       | Public path                              |
| -------------------------------------------------------------------- | ---------- | ---------------------------------------- |
| `web` (Next.js)                                                      | `apps/web` | `/*`                                     |
| `api` (Express, entry `vercel-entry.mjs` → bundled `dist/index.mjs`) | `apps/api` | `/api/*` (path passed through unchanged) |

There are no service bindings: the browser calls `/api` directly and the web app never calls the
API from server code. In the Vercel project, leave the Root Directory as the repo root.

**Vercel environment variables** (Project → Settings → Environment Variables, shared by both services):

| Name           | Value                                                                             |
| -------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL` | Neon **pooled** connection string (`…-pooler…`, `sslmode=verify-full`)            |
| `JWT_SECRET`   | 48+ random bytes (see `apps/api/.env.example`)                                    |
| `CORS_ORIGIN`  | Optional. Same-domain requests (production and every preview) are already allowed |

**Database (Neon).** Migrations and the exercise/tag seed run from GitHub Actions
(`.github/workflows/migrate.yml`) after CI passes on `main`, or on demand from the Actions tab. They do
not run in the Vercel build, so preview deployments never change the production database. The workflow
reads the repository secret `PRODUCTION_DATABASE_URL`.

The API health check is `GET /api/health`. Never commit secrets; they live in Vercel and GitHub
settings and in local `.env` files, which are git-ignored.

Locally, `npm run dev:web` forwards `/api/*` to the Express server at `API_ORIGIN`
(default `http://localhost:4000`); on Vercel that forwarding is switched off and `vercel.json` routes it.

## Credits

Limitation tags: see [`db/tags/README.md`](db/tags/README.md).

Exercise data: [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (public domain).
