# Version state machine

```mermaid
stateDiagram-v2
    [*] --> draft: Maker creates a version (file stored)
    draft --> scoring: System creates a scoring_job
    scoring --> in_review: All 3 checks scored
    scoring --> scoring_failed: Out of retries
    scoring_failed --> scoring: Maker/Admin clicks Rescore
    in_review --> approved: Checker approves
    in_review --> rejected: Checker rejects (comment required)
    approved --> released: Admin confirms release
    rejected --> [*]
    released --> [*]
```

GitHub and VS Code render mermaid blocks. For a PNG, paste the block into https://mermaid.live and export.

## Allowed transitions

| From | To | Who | Condition | Enforced by |
|---|---|---|---|---|
| (new) | `draft` | Maker | Maker role in the campaign; PNG/JPG/PDF ≤ 20 MB | RPC `create_version` |
| `draft` | `scoring` | System | Right after the version is created, same transaction | RPC `create_version` |
| `scoring` | `in_review` | Job runner | 3 valid `check_results` | Job runner (service role) |
| `scoring` | `scoring_failed` | Job runner | 4th failed attempt (1 initial + 3 retries after 10 s, 30 s, 90 s) | Job runner |
| `scoring_failed` | `scoring` | Maker or Admin | A new job is created | RPC `request_rescore` |
| `in_review` | `approved` | Checker | Not the uploader of the version | RPC `submit_review` + trigger |
| `in_review` | `rejected` | Checker | Not the uploader; non-empty comment | RPC `submit_review` + trigger |
| `approved` | `released` | Admin | Release record with the file's sha256 | RPC `release_version` |

Every other pair is refused by the `guard_version_transition` trigger, even when called with the service role.

The job runner is `lib/jobs/queue.ts`. It runs inside the web app right after upload or rescore, every minute via Supabase `pg_cron` → `/api/cron/scoring`, or in the optional `npm run worker` process.

## Principles

- **Versions only move forward.** There is no way back. To fix a rejected version the maker uploads version n+1; v1 stays `rejected`.
- **`rejected` and `released` are final.** A released version is locked: no change to the file, status or metadata, and no further review.
- **`scoring_failed` has a way out** (Rescore), so no version is ever stuck.
- **Stuck jobs:** a job `running` for more than 10 minutes goes back to `pending` (`reap_stuck_jobs`); the version stays in `scoring` meanwhile.
- **Overrides do not change status.** A checker override only adds a row to `review_decisions`; the original AI score in `check_results` is never modified.
