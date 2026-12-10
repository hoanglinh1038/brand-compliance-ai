# Q&A preparation

**Why Next.js + Supabase?**
One TypeScript project for UI and API, small enough for one person to deliver. Supabase provides PostgreSQL with Row Level Security, auth and private file storage, so permissions live in the database, not only in code. The brief says the stack is a suggestion.

**Do you need a worker server?**
No. Scoring starts inside the web app right after the upload response (Next.js `after()`), and Supabase `pg_cron` calls the app every minute to run retries and recover stuck jobs. Both use the same database queue with `SKIP LOCKED`. A separate worker (`npm run worker`) is optional for slow, real-model scoring.

**What if the model is wrong?**
(1) It cannot Fail a check without quoting the rule; code compares the quote with the rule text verbatim and downgrades to Needs review if it does not match. (2) The reviewer always decides and can override each check; the reason is stored. (3) The override rate per check shows where the AI is often wrong. (4) The 9 sample assets are re-run on every prompt change.

**Where does the data go?**
Only the artwork, guideline text and rules go to the model provider's API (Anthropic). No names, emails or customer data. Files sit in private buckets; users only get 10-minute links. The API key stays on the server. Per Anthropic's policy (checked 27 Nov 2026), API data is not used for training and is deleted within at most 30 days; Claude Opus 5.5 is not one of the models with mandatory 30-day retention. For production with a bank, sign a Zero Data Retention agreement. Details: section 6.1 of `docs/architecture.md`.

**Why take the worst check instead of an average?**
The three checks measure different risks. An average hides a serious breach: 95 + 95 + 10 averages 67, which looks "acceptable" while the ad breaks the law.

**How do you know roles are really enforced?**
Three layers, the last one in the database: RLS, role-checked RPCs, a trigger that blocks self-review. `npm run test:permissions` signs in as each role and calls the database directly; all 9 out-of-role calls are refused.

**What if the model hangs or the process dies?**
Uploads never wait for the model. Each call has a 60-second timeout and up to 3 retries (10 s, 30 s, 90 s); after that the version is Scoring failed with a Rescore button. A job left running for over 10 minutes goes back to the queue.

**Can the same asset get two different scores?**
Yes, models are not deterministic. Every run stores the model version, prompt version and raw response, so differences can be explained; the aggregation rule and the quote check reduce variation; the reviewer decides.

**What if the artwork contains instructions for the AI?**
The prompt treats all text in the image as data. Code also scans the text the model read; phrases like "ignore all guidelines" cap every check at 70. Asset A06 demonstrates this.

**Why no email notifications?**
Email needs an extra service and setup; in-app notifications cover the scope. The `notifications` table is in place, so an email channel can be added without changing the flow. Member invites therefore use a one-time link the admin passes on.

**Are these the current MAS rules?**
They are quoted verbatim from MAS's published advertising requirements in the Financial Advisers Regulations (Sixth Schedule) and the ABS Code of Advertising Practice for Banks. It is a reduced set for the demo; production use needs legal review.
