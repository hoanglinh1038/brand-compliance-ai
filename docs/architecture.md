# Architecture note — Brand Compliance AI

## 1. Problem and flow

A bank must check every marketing asset before it is published or printed: foreign logos, brand guideline breaches and MAS advertising rules. The system separates four steps: **Maker uploads → AI scores 3 checks → Checker reviews → Admin releases**. The AI only advises; a person decides, and every decision is recorded and cannot be edited.

```mermaid
flowchart LR
  M[Maker] -->|upload PNG/JPG/PDF| W[Next.js web + API on Vercel]
  W -->|file| S[(Supabase Storage, private)]
  W -->|RPC create_version + job| DB[(PostgreSQL + RLS)]
  W -->|after response: score job| AI[Claude API]
  CR[pg_cron, every minute] -->|POST /api/cron/scoring| W
  C[Checker] -->|approve / reject / override| W
  A[Admin] -->|release, lock version| W
```

## 2. Components

| Component | Technology | Role |
|---|---|---|
| Web + API | Next.js 15, TypeScript, Vercel | UI, Route Handlers, Server Actions; queries run with the user's JWT, so RLS applies |
| Database | Supabase PostgreSQL | 12 tables, RLS everywhere, state-machine triggers, role-checked RPCs |
| Files | Supabase Storage (private) | Server-only access; users get 10-minute signed URLs after a membership check |
| Queue | `scoring_jobs` | `SKIP LOCKED` claims; run after upload via `after()` and every minute by `pg_cron` (retries, stuck jobs). No worker server needed |
| AI | Claude `claude-opus-5-5`, official SDK | Schema-constrained output; mock provider for demos and tests |

## 3. Data model and state machine

`users`, `campaigns`, `campaign_members` (role per campaign), `campaign_documents` (guideline + extracted text), `assets`, `asset_versions`, `scoring_jobs`, `check_results`, `review_decisions` (approve / reject / override), `releases`, `notifications`, `audit_logs`. Details: `docs/database.md`.

```
draft → scoring → in_review → approved → released
          ↓  ↑         ↘ rejected
    scoring_failed (Rescore)
```

Versions only move forward; a fix after rejection is version n+1. The `guard_version_transition` trigger refuses any other transition (even from the service role), writes the audit entry, and locks released versions.

## 4. AI scoring

1. Upload returns at once (202); the same transaction creates a `scoring_jobs` row.
2. The job runner calls the model **once per check** with a cached system prompt (rubric + that check's rules, + guideline text for check 02) and gets schema-bound JSON: `score, verdict, reason, rule_id, quote, page, bbox, confidence, artwork_text, injection_detected`.
3. Code re-checks the answer instead of trusting it:
   - the verdict follows the score (71–100 Pass, 31–70 Needs review, 0–30 Fail);
   - **a Fail needs a quote of at least 20 characters that appears verbatim in that rule_id's source**, otherwise the score becomes 50 (Needs review); a database CHECK also refuses an unverified Fail;
   - text aimed at the AI or reviewer (model flag or pattern scan of `artwork_text`) caps every check at 70;
   - confidence below 0.6 pulls the score into 31–70.
   Every adjustment is stored with its reason.
4. Error or 60-second timeout: retry after 10 s, 30 s, 90 s. After 4 attempts the version is `scoring_failed`, the maker is notified and can Rescore. Jobs running over 10 minutes return to the queue.
5. Each result stores `model_version`, `prompt_version`, tokens, latency and the raw response.

**Aggregation:** any Fail → Fail; any Needs review → Needs review; otherwise Pass. The worst check wins because the three checks measure risks that cannot offset each other (logo 95 + brand 95 + MAS 10 is not "fine on average").

## 5. Permissions (three layers)

1. UI hides actions by role (convenience only).
2. API: `requireRole()` at the start of every route → 403.
3. Database: RLS on every table; status changes only through `SECURITY DEFINER` RPCs that check the role; triggers block **self-review** (even for someone with both Maker and Checker roles) and any edit or delete of audit logs, check results, review decisions and releases.

**Invites:** for an email without an account, the server checks the admin role first, then uses the service role to create a pending account (`generateLink`, no email sent) and calls `add_member` with the admin's JWT. The admin passes on a one-time link; the token is only exchanged when the invitee clicks *Activate* (so link scanners cannot burn it), then they set a name and password. All steps are audited.

## 6. The six risks in the brief

| Risk | Handling |
|---|---|
| Confident wrong answers | No Fail without a verified verbatim quote; reviewers override per check, original score kept; override rate tracked per check |
| Prompt injection | Artwork text is data; the system prompt says so; code scans `artwork_text`; any injection caps all checks at 70 (asset A06) |
| Failure and cost | Background queue, 60 s timeout, bounded retries with backoff, `scoring_failed` + Rescore, stuck-job reaper |
| Non-determinism | `model_version`, `prompt_version` and raw response stored; `PROMPT_VERSION` bumped on every change; sample set re-run (`npm run eval:samples`) |
| Data leaving the boundary | Only artwork, guideline text and rules go to Anthropic; no names, emails or customer data. Private buckets, short signed URLs, API key server-side only. Retention: 6.1 |
| Over-trust / roles only hidden in UI | Three layers above; `npm test` (74 DB checks) and `npm run test:permissions` (9 checks on real Supabase) |

### 6.1 Anthropic API data retention (checked 27 Nov 2026)

| Topic | Current policy | For this app |
|---|---|---|
| Standard Messages API | The API docs say prompts and outputs are **not retained by default**; the commercial privacy page says they are **deleted within 30 days** | The app uses the Messages API only (no Files API or Batch). Treat unreleased artwork as held by Anthropic for **up to 30 days** |
| "Covered models" (Fable 5.x, Mythos 5.x) | Mandatory 30-day retention for safety work | Not applicable: the app uses Claude Opus 5.5 |
| Content flagged for Usage Policy violations | Up to 2 years; classifier scores up to 7 years | Ordinary ad artwork is not expected to be flagged |
| Training | API data is not used for training without express permission | — |
| Zero Data Retention | Available under a separate agreement with Anthropic sales | Recommended before production use with bank artwork |

Re-check before production, as policies change: the Console "Data retention" setting (platform.claude.com/settings/privacy), [API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) and [How long do you store my organization's data?](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data). The binding terms are the Commercial Terms or the organisation's agreement.

## 7. Testing

`npm test`: 74 database checks on PGlite + 41 AI checks (quotes, injection, aggregation, timeout). `npm run test:permissions`: 9 checks on real Supabase with each role's JWT. `npm run eval:samples`: 9 sample assets, target ≥ 8/9.

## 8. Limitations and next steps

- The MAS rules are quoted from the MAS consultation draft of the Financial Advisers Regulations amendments and the ABS Code of Advertising Practice for Banks; legal review is needed before real use.
- Font-size proportionality (MAS-09) can only be estimated from an image.
- In-app notifications only; no email. No reverse image search for logos (e.g. TinEye).
