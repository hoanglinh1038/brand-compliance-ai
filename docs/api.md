# API

Next.js Route Handlers under `app/api/`. Every route requires a signed-in user (Supabase Auth cookie session) and returns **401** otherwise, except `/api/cron/scoring`, which checks its own bearer token. The "Perm." column refers to [permissions.md](permissions.md).

**Common errors:** `400` invalid input (zod) · `401` not signed in · `403` wrong role, self-review, locked version (Postgres `42501`) · `404` not found or not a member · `409` invalid status transition (Postgres `22023`) · `413` file over 20 MB · `415` wrong file type.

## Campaigns and members

| Method | Path | Role | Perm. | In | Out |
|---|---|---|---|---|---|
| GET | `/api/campaigns` | member | P5 | — | `[{ id, code, name, deadline, my_roles[] }]`, nearest deadline first |
| POST | `/api/campaigns` | org admin | P1 | `{ code, name, description?, deadline? }` | `201 { id, code }` (the caller becomes owner and Admin) |
| GET | `/api/campaigns/:id` | member | P5 | — | `{ campaign, my_roles, counts_by_status }` |
| PATCH | `/api/campaigns/:id` | admin | P2 | `{ name?, description?, deadline?, allowed_logos? }` | `{ campaign }` |
| GET | `/api/campaigns/:id/documents` | member | P5 | — | `[{ id, kind, file_name, sha256, chars, created_at }]` |
| POST | `/api/campaigns/:id/documents` | admin | P3 | multipart `file` (PDF), `kind` | `201 { id, pages, extracted_chars }` |
| GET | `/api/campaigns/:id/members` | member | P5 | — | `[{ user_id, email, full_name, roles[], pending }]` |
| POST | `/api/campaigns/:id/members` | admin | P4 | `{ email, role }` | `201 { user_id, role, invited, invite_link }`. An email without an account gets `invited: true` and a one-time activation link |
| DELETE | `/api/campaigns/:id/members/:userId/:role` | admin | P4 | — | `204` |

## Assets and versions

| Method | Path | Role | Perm. | In | Out |
|---|---|---|---|---|---|
| GET | `/api/campaigns/:id/assets` | member | P5 | — | `[{ id, name, latest, version_count }]` |
| POST | `/api/campaigns/:id/assets` | maker | P7 | multipart `name`, `file` | `202 { asset_id, version_id, version_no, status: "scoring" }` |
| GET | `/api/assets/:id` | member | P5 | — | `{ asset, campaign, versions }` |
| POST | `/api/assets/:id/versions` | maker | P7 | multipart `file` | `202 { version_id, version_no, status: "scoring" }` |
| GET | `/api/versions/:id` | member | P5 | — | `{ version, job, checks, ai_overall, effective_overall, decisions, release, ... }` |
| GET | `/api/versions/:id/file` | member | P6 | `?redirect=1` optional | `{ url, expires_in: 600 }` (signed URL), or a redirect to it |
| POST | `/api/versions/:id/rescore` | maker, admin | P8 | — | `202 { status: "scoring" }` · `409` if not `scoring_failed` |

Uploads return at once (`202`) without waiting for the model; scoring starts after the response. The version page refreshes every 3 seconds while the status is `scoring` to show "check x of 3".

**Server-side upload:** check the file type (magic bytes, not the extension) and size → sha256 → store in bucket `assets` at `{campaign_id}/{asset_id}/{uuid}-{file name}` with the service role → call RPC `create_version` with the user's JWT. If the RPC fails, the stored file is deleted.

## Review

| Method | Path | Role | Perm. | In | Out |
|---|---|---|---|---|---|
| GET | `/api/review` | checker | P9 | `?campaign_id=` | `[{ version_id, asset_name, campaign, ai_overall, has_needs_review, ... }]` (excludes the caller's own uploads) |
| POST | `/api/versions/:id/review` | checker who is not the uploader | P9–P11 | `{ action: "approve" \| "reject" \| "override", comment?, check_result_id?, override_verdict?, override_score? }` | `{ decision_id, version_status }` |

`reject` needs a `comment`; `override` needs `check_result_id`, `override_verdict` and a `comment`. Approving is allowed even when the AI suggests Fail (the reviewer decides), but the UI warns and suggests overriding the check with a reason first.

## Release

| Method | Path | Role | Perm. | In | Out |
|---|---|---|---|---|---|
| GET | `/api/release` | admin | P12 | `?campaign_id=` | `[{ version_id, asset_name, approved_by, approved_at, ... }]` |
| POST | `/api/versions/:id/release` | admin | P12 | `{ note? }` | `{ release_id, sha256, released_at }` · `409` if not approved |
| GET | `/api/versions/:id/print-file` | member | P13 | — | Redirect to a signed URL named `{CAMPAIGN_CODE}_{asset}_v{n}.{ext}` · `409` if not released |

## History and notifications

| Method | Path | Role | Perm. | In | Out |
|---|---|---|---|---|---|
| GET | `/api/audit` | member | P14 | `?campaign_id=&version_id=&before=` | `[{ id, at, actor, action, version, details, summary }]` |
| GET | `/api/notifications` | anyone | P16 | `?unread=1` | `[{ id, type, message, created_at, read_at }]` |
| POST | `/api/notifications/:id/read` | owner | P16 | `all` as id marks everything read | `204` |

## Scoring queue

| Method | Path | Caller | In | Out |
|---|---|---|---|---|
| POST | `/api/cron/scoring` | Supabase `pg_cron` (migration 0004) | `Authorization: Bearer <token generated in the database>` | `{ reaped, processed }` · `401` on a wrong token |

## Not exposed

- No endpoint edits or deletes a version, check result, review decision, release or audit entry. The database blocks these too.
- The job runner does not call the user API; it reads `scoring_jobs` with the service role through `claim_scoring_job()` and `reap_stuck_jobs()`.
