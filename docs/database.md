# Database design

Full SQL: [supabase/migrations/](../supabase/migrations/) — `0001_init.sql` (schema, RLS, triggers, RPCs), `0002_auth_profile.sql` (auth → users sync), `0003_campaign_rpcs.sql` (campaign/member/document RPCs), `0004_scoring_cron.sql` (pg_cron queue trigger), `0005_english_messages.sql` (English notification texts). Apply with `npm run db:migrate`; `npm run test:db` runs them all on PGlite.

## ERD

```mermaid
erDiagram
    users ||--o{ campaign_members : "is member"
    campaigns ||--o{ campaign_members : "has"
    campaigns ||--o{ campaign_documents : "attaches"
    campaigns ||--o{ assets : "contains"
    assets ||--o{ asset_versions : "has versions"
    asset_versions ||--o{ scoring_jobs : "scored by"
    scoring_jobs ||--o{ check_results : "produces (3 rows)"
    asset_versions ||--o{ check_results : ""
    asset_versions ||--o{ review_decisions : "reviewed"
    check_results ||--o{ review_decisions : "overridden"
    asset_versions ||--o| releases : "released"
    users ||--o{ notifications : "receives"
    campaigns ||--o{ audit_logs : ""
    asset_versions ||--o{ audit_logs : ""

    users { uuid id PK "= auth.users.id" text email bool is_org_admin }
    campaigns { uuid id PK text code UK text name uuid owner_id FK date deadline text_arr allowed_logos }
    campaign_members { uuid campaign_id PK,FK uuid user_id PK,FK app_role role PK }
    campaign_documents { uuid id PK uuid campaign_id FK document_kind kind text file_path text sha256 text extracted_text }
    assets { uuid id PK uuid campaign_id FK text name }
    asset_versions { uuid id PK uuid asset_id FK int version_no version_status status text file_path text sha256 uuid uploaded_by FK timestamptz locked_at }
    scoring_jobs { uuid id PK uuid version_id FK job_status status int attempts timestamptz next_run_at text last_error int progress }
    check_results { uuid id PK uuid version_id FK check_type check_type int score verdict verdict text reason text rule_id text quote bool quote_verified jsonb bbox numeric confidence text model_version text prompt_version jsonb raw_response }
    review_decisions { uuid id PK uuid version_id FK uuid reviewer_id FK review_action action uuid check_result_id FK verdict override_verdict text comment }
    releases { uuid id PK uuid version_id FK,UK uuid released_by FK text file_sha256 }
    notifications { uuid id PK uuid user_id FK text type text message timestamptz read_at }
    audit_logs { bigint id PK uuid actor_id FK text action uuid entity_id jsonb details timestamptz created_at }
```

Outside `public`: `private.cron_config` (app URL + cron token, no access for users) and `private.schema_migrations` (applied migration files).

## What the brief asks to record

| Required | Where |
|---|---|
| Asset and version | `assets`, `asset_versions.version_no`, `file_path`, `sha256` |
| Score per check | `check_results.score`, `verdict` |
| Reason and rule | `check_results.reason`, `rule_id`, `quote`, `quote_verified` |
| Approver and decision | `review_decisions.reviewer_id`, `action`, `comment` |
| Overrides (AI score kept) | `review_decisions.override_verdict/score`; `check_results` cannot be edited |
| Timestamps | `created_at` on every table, `releases.released_at` |
| Who released which file | `releases.released_by`, `file_sha256` |
| AI trace | `check_results.model_version`, `prompt_version`, tokens, `raw_response` |
| History that cannot be changed | `audit_logs` + trigger blocking UPDATE/DELETE/TRUNCATE |

## Rules the database enforces (even for the service role)

| Rule | Mechanism | Checklist scenario |
|---|---|---|
| Invalid status transition (rejected → approved…) | Trigger `guard_version_transition` | #3, #4 |
| Editing or reviewing a released version | Triggers `guard_version_transition`, `guard_review` | #5 |
| Overwriting an earlier version's file | Immutable file columns + `unique(asset_id, version_no)` + no delete | #2 |
| Reviewing your own upload | Trigger `guard_review` | #10 |
| Editing or deleting the audit log | Trigger `forbid_mutation` | #14 |
| A Fail without a verified quote | CHECK on `check_results` | #7 |
| Rejecting or overriding without a comment | CHECK on `review_decisions` | — |
| Two active scoring jobs for one version | Unique index `scoring_jobs_one_active` | — |

Status changes made by the job runner use the service role, so `auth.uid()` is null and the audit entry shows the actor as "System". That is intended.

`npm run db:reset-demo -- --yes` is the only way to empty the audit log: it needs the database owner connection (`DATABASE_URL`), which the web app never has.
