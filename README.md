# Brand Compliance AI

An AI-assisted maker–checker platform for approving bank marketing assets:
**Maker uploads → AI scores 3 checks (foreign logos, brand guidelines, MAS advertising rules) → Checker reviews → Admin releases for print.**
The AI only advises. Every score comes with a reason, a rule ID and a verbatim quote from the rule; a person makes the decision, and every decision is recorded and cannot be edited.

- Architecture and how the risks are handled: [docs/architecture.md](docs/architecture.md)
- Demo walkthrough (7 minutes): [docs/demo-script.md](docs/demo-script.md)
- API, permissions, state machine, database: [docs/](docs/)

## Requirements

| Software | Version | Notes |
|---|---|---|
| Node.js | 20.9 or later | `winget install OpenJS.NodeJS.LTS` |
| Supabase account | Free plan | Or Supabase running locally (needs Docker) |
| Anthropic API key | — | Optional: with `AI_PROVIDER=mock` the whole flow runs without a key |

## Setup

```powershell
npm install
```

```powershell
Copy-Item .env.example .env.local
```

Fill in `.env.local`:

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys (Legacy: `anon` and `service_role`) |
| `DATABASE_URL` | Supabase → **Connect** → Direct → **Session pooler** URI, with your database password. Used only by `db:migrate` / `db:reset-demo` on your machine; never set it on Vercel |
| `SEED_PASSWORD` | Choose one; it becomes the password of the demo accounts |
| `AI_PROVIDER` | `mock` (fixed results for the sample assets) or `anthropic` (live Claude) |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys (only with `AI_PROVIDER=anthropic`) |
| `AI_MODEL`, `AI_EFFORT` | Default `claude-opus-5-5`, `high` |
| `PROMPT_VERSION` | Bump whenever the prompt or the rule set changes |
| `SITE_URL` | The deployed URL (e.g. `https://<app>.vercel.app`), used in invite links. Leave empty locally |
| `APP_TIMEZONE` | Time zone for displayed dates. Default `Asia/Ho_Chi_Minh` |
| `INLINE_SCORING` | Set to `0` to stop the web app from scoring after upload (when a separate worker runs) |

## Database

Migrations live in `supabase/migrations/` and run in order:

| File | Content |
|---|---|
| `0001_init.sql` | Schema, enums, RLS, triggers (state machine, append-only audit, no self-review), RPCs |
| `0002_auth_profile.sql` | `auth.users` → `public.users` sync |
| `0003_campaign_rpcs.sql` | Campaign, member and document RPCs |
| `0004_scoring_cron.sql` | `pg_cron` job that calls `/api/cron/scoring` every minute |
| `0005_english_messages.sql` | English notification texts for databases created earlier |

**Supabase cloud:**

```powershell
npm run db:migrate
```

It records applied files in `private.schema_migrations`, so it is safe to run again. (You can also paste each file into the SQL Editor in order.)

**Local Supabase (Docker):** `npx supabase init`, `npx supabase start`, `npx supabase db reset`.

## Demo data

Optionally download a sample brand guideline to `sample-assets/guideline.pdf` so check 02 has a document to read:
https://www.westpac.com.au/content/dam/bom/downloads/styleguides/bom-brand-guidelines.pdf

```powershell
npm run seed -- --allow-remote
```

(Drop `-- --allow-remote` for local Supabase.) This creates five accounts, the campaign **SAVE-2026 "Year-end Savings & Investment 2026"** and four assets in different states:

| Email | Role in SAVE-2026 |
|---|---|
| admin@demo.local | Admin (and organisation admin, can create campaigns) |
| maker@demo.local | Maker |
| checker@demo.local | Checker |
| both@demo.local | Maker + Checker (to show the no-self-review rule) |
| outsider@demo.local | Not in the campaign |

Password: the value of `SEED_PASSWORD`.

| Asset | State after seeding |
|---|---|
| A01 "12-month fixed deposit banner" | Released |
| A02 "Card cashback social post" | In review, AI suggests Fail (another bank's logo) |
| A05 "5% interest rate ad" | In review, AI suggests Needs review |
| A07 "Mobile payments lifestyle photo" | Scoring failed (to demo Rescore) |

`A04.png` and `A04_v2.png` are kept for the live demo. To start again from an empty database (deletes every campaign, file, audit entry and account):

```powershell
npm run db:reset-demo -- --yes
```

## Run

```powershell
npm run dev
```

Open http://localhost:3000. Scoring runs inside the web app right after each upload or rescore (`lib/jobs/kick.ts`, using Next.js `after()`), so no separate process is needed.

Optional: `npm run worker` runs a long-lived scoring worker (useful locally when Supabase cron cannot reach your machine, or with a real model whose calls take longer). Set `INLINE_SCORING=0` if you want only the worker to score.

## How scoring runs

1. Upload stores the file, creates version n+1 and a `scoring_jobs` row in one transaction, and returns immediately.
2. After the response, the web app claims due jobs (`FOR UPDATE SKIP LOCKED`) and scores the three checks.
3. Supabase `pg_cron` calls `POST /api/cron/scoring` every minute. It runs retries that are due (backoff 10 s, 30 s, 90 s), returns jobs stuck for more than 10 minutes to the queue, and scores anything left. The bearer token is generated inside the database and checked by an RPC only the service role can call.
4. After 4 failed attempts the version becomes **Scoring failed** and the maker is notified; **Rescore** puts it back in the queue.

After deploying, tell the cron job where the app lives (SQL Editor, once):

```sql
update private.cron_config set app_url = 'https://<your-app>.vercel.app';
```

## Inviting members

On a campaign's **Members** page an admin enters an email and a role. An existing account gets the role immediately. An email without an account gets a pending account and the admin receives a **one-time activation link** (no email is sent; Supabase Free sends very few). The invitee opens the link, clicks **Activate account** (`/auth/confirm`), then sets a name and password (`/auth/set-password`). The admin can create a new link while the invite is pending. Invites, new links and activations are written to the audit log.

## Tests

| Command | What it checks | Needs Supabase |
|---|---|---|
| `npm test` | 74 database checks (PGlite: migrations, state machine, RLS, triggers, cron token) + 41 AI checks (quote verification, injection, aggregation, timeout, sample set) | No |
| `npm run test:permissions` | 9 checks: signs in as each role and calls Supabase directly; every out-of-role call must be refused | Yes, after `seed` |
| `npm run eval:samples` | Runs the 9 sample assets through the AI and compares with `sample-assets/expected-verdicts.csv` (target ≥ 8/9) | No (calls the model) |
| `npm run typecheck` | TypeScript | No |

`supabase/tests/db_guards.sql` can be pasted into the Supabase SQL Editor to check the database guards on the real project (runs inside a transaction and rolls back).

## Sample assets

`sample-assets/` holds A01–A08 and A04_v2, generated with `npm run assets:make`. Expected verdicts are in `expected-verdicts.csv`; actual results go to `results-<model>-<prompt>.csv`. Every file carries "SAMPLE TEST ASSET – NOT A REAL ADVERTISEMENT" and is for internal testing only.

## Project layout

```
app/                  Pages and API (Next.js App Router)
  api/                Route Handlers; each calls requireRole() first
  api/cron/scoring    Queue runner called by Supabase pg_cron
  auth/               Invite activation and set-password pages
  campaigns/ assets/ versions/ review/ release/ audit/ notifications/ login/
  workflow-actions.ts Server Actions for upload → review → release
lib/
  auth/permissions.ts requireUser, requireRole
  services/           Logic shared by the API and the UI
  jobs/               Scoring queue (queue.ts) and post-response trigger (kick.ts)
  ai/                 Prompts, schema, providers (Claude / mock), post-processing guards, scorer
  scoring.ts          Thresholds and the worst-verdict rule
  format.ts           Date formatting with an explicit time zone
worker/index.ts       Optional long-running worker
rules/                MAS, brand and logo rules (verbatim quotes), rubric, sources
supabase/migrations/  Schema, RLS, triggers, RPCs, cron
scripts/              Seed, reset, migrate, tests, sample assets, evaluation
docs/                 Architecture, database, permissions, API, demo script, Q&A
sample-assets/        Sample assets and expected verdicts
```

## Deployment

- **Web + API + scoring:** Vercel. Import the repository and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_PROVIDER` (and `ANTHROPIC_API_KEY` for live AI), `SITE_URL`, optionally `APP_TIMEZONE`. Do **not** set `DATABASE_URL` there.
- **Database, auth, files, cron:** Supabase. Run `npm run db:migrate`, then set `private.cron_config.app_url` as shown above.
- No worker server is needed.
- Supabase Free pauses a project after 7 days without activity; open the app or the dashboard before a demo and click **Restore** if it was paused.
