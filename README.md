# Janan Luwum Dining Hall — website and staff portal

Public website and staff portal for **Janan Luwum Dining Hall**, the main dining hall at
Uganda Christian University (catering by Pearlek Classic Hotels & Travel Courts Limited).

- **Public site:** Home, weekly Menu, Meal Plans, About, Feedback, Contact, Privacy notice.
- **Staff portal (`/admin`):** sign-in, dashboard and reports, menu editor with preview,
  meal plans and prices, contacts and hours, announcements, feedback inbox, staff accounts,
  audit log. Prices, plan names and contact details can only be published after an
  Administrator verifies them; every published version is kept and can be restored.

Stack: Next.js 15.5 (App Router, TypeScript strict) · Tailwind CSS 4 · Supabase (Postgres,
Auth, PostgREST) · Zod · Vitest · Playwright + axe. Hosting: any Next.js host (see
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## Documentation

| Document                                     | Contents                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| [docs/HANDOVER.md](docs/HANDOVER.md)         | What was built, what was tested, what is live, what is outstanding             |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)     | Production setup, environment, migrations, smoke tests, rollback               |
| [docs/OPERATIONS.md](docs/OPERATIONS.md)     | Staff onboarding, content workflow, backups and restore, retention, monitoring |
| [docs/SECURITY.md](docs/SECURITY.md)         | Security model, controls and their tests, known limits                         |
| [docs/decision-log.md](docs/decision-log.md) | All project decisions and pending management decisions                         |

## Local development

Requirements: Linux x64, Node 22, npm 11.21, PostgreSQL 16 server binaries
(`/usr/lib/postgresql/16/bin`), `curl`. No Docker needed: the local stack runs the real
Supabase Auth and PostgREST binaries.

```bash
npm ci
bash dev/stack/fetch-binaries.sh      # Supabase Auth, PostgREST, age, gitleaks (checksum-verified)
sudo bash dev/stack/pg-up.sh          # disposable local Postgres on port 54329
bash dev/stack/up.sh --fresh          # builds jldh_dev the way Supabase does, starts the API stack
npm run dev                           # http://localhost:3000 (staff portal at /admin)
```

Optional: load the **draft** content transcribed from the dining hall's documents
(unpublished; staff must review, verify and publish it):

```bash
source dev/stack/env.sh
PGPASSWORD=$PW_APP_OWNER psql -h 127.0.0.1 -p 54329 -U app_owner -d jldh_dev -f supabase/seed/content-drafts.sql
```

Local secrets are generated on first use into `dev/stack/.secrets` (git-ignored). Local
test staff accounts: `node scripts/create-test-staff.mjs .e2e/staff.json` after
`source dev/stack/env.sh`.

## Tests

| Command                                                       | What it runs                                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | Static checks                                                                                   |
| `npm run test:unit`                                           | Unit tests (env safety rules, validation, visitor key, formatting)                              |
| `npm run test:db`                                             | Database suite: grants, RLS, triggers, concurrency, feedback limits, audit, publication         |
| `npm run test:e2e`                                            | Browser suite against a production build and the real local stack, desktop and mobile, with axe |
| `bash scripts/backup/drill.sh`                                | Encrypted export, restore into a fresh database, manifest verification                          |
| `dev/bin/gitleaks git .`                                      | Secret scan of the full history                                                                 |

CI runs all of these on every pull request (`.github/workflows/ci.yml`).

## Repository layout

```
app/(public)/        public pages            app/admin/          staff portal + server actions
components/          UI components           lib/                env, data access, auth, feedback, validation
content/site.ts      static wording + source  supabase/migrations/  database (apply in order)
supabase/seed/       draft content (unpublished) scripts/backup|ops/   backup, restore, owner procedures
dev/stack/           local Supabase-equivalent stack (dev/test only)
tests/unit|db|e2e/   test suites             docs/               documentation
```
