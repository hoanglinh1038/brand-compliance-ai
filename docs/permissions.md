# Permission matrix

Roles are assigned **per campaign** (`campaign_members`). One person can hold several roles in a campaign, and different roles in different campaigns.

Legend: ✅ allowed · ❌ blocked (403) · — not applicable

| # | Action | Maker | Checker | Admin | Org admin* | Enforced by |
|---|---|---|---|---|---|---|
| P1 | Create a campaign | ❌ | ❌ | ❌ | ✅ | RPC `create_campaign` |
| P2 | Edit campaign details | ❌ | ❌ | ✅ | — | RLS `campaigns_update` |
| P3 | Attach a guideline document | ❌ | ❌ | ✅ | — | RPC `add_campaign_document` |
| P4 | Invite members, add/remove roles | ❌ | ❌ | ✅ | — | `requireRole(admin)` before any invite; RPCs `add_member` / `remove_member` check again (last admin cannot be removed) |
| P5 | View campaign, assets, versions, AI results | ✅ | ✅ | ✅ | — | RLS `*_select` (`is_member`) |
| P6 | Download a version's file (10-minute signed URL) | ✅ | ✅ | ✅ | — | API checks membership before signing |
| P7 | Create an asset, upload a version | ✅ | ❌ | ❌ | — | RPC `create_version` |
| P8 | Request rescore (`scoring_failed`) | ✅ | ❌ | ✅ | — | RPC `request_rescore` |
| P9 | Approve a version | ❌ | ✅ ** | ❌ | — | RPC `submit_review` + trigger `guard_review` |
| P10 | Reject a version (comment required) | ❌ | ✅ ** | ❌ | — | as P9 |
| P11 | Override a single check (reason required) | ❌ | ✅ ** | ❌ | — | as P9 |
| P12 | Release an approved version | ❌ | ❌ | ✅ | — | RPC `release_version` |
| P13 | Download the released print file | ✅ | ✅ | ✅ | — | API, only for `released` versions |
| P14 | View decision history (audit log) | ✅ | ✅ | ✅ | — | RLS `audit_select` |
| P15 | Edit or delete the audit log | ❌ | ❌ | ❌ | ❌ | Trigger `forbid_mutation` (blocks the service role too) |
| P16 | View notifications | own only | own only | own only | — | RLS `notif_select` |

\* Org admin: the `users.is_org_admin` flag, used only to create campaigns. The creator automatically becomes the campaign's Admin and owner.

\*\* **Maker–checker separation:** the uploader of a version can **never** approve, reject or override it, even with the Checker role in that campaign. Enforced by the `guard_review` trigger in the database, not only in the UI.

## Three layers

1. **UI** hides actions by role. Convenience only, not a security layer.
2. **API** (`lib/auth/permissions.ts`) calls `requireRole(campaignId, roles)` at the start of each route and returns 403. Postgres error `42501` from an RPC is also mapped to 403.
3. **Database** (RLS + `SECURITY DEFINER` RPCs + triggers) is the final check, even when someone calls Supabase directly with their own JWT.

`npm run test:permissions` signs in as each role and calls Supabase directly: 9 out-of-role calls, all refused.

## Mapping to the test checklist

| Scenario | Permission |
|---|---|
| #9 Maker calls the approve API → 403 | P9 |
| #10 Uploader with the Checker role reviews their own version → 403 | P9 (\*\*) |
| #11 Checker calls the release API → 403 | P12 |
| #12 Non-member opens a file or calls the API → 403 | P5, P6 |
| #14 UPDATE/DELETE on the audit log is refused | P15 |
