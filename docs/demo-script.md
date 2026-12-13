# Demo script — target 7 minutes

**Before you start:** run `npm run db:reset-demo -- --yes` and `npm run seed -- --allow-remote` for clean data. Open three browser windows (one normal + two private, `Ctrl+Shift+N`) on https://brand-compliance-ai.vercel.app signed in as `maker@demo.local`, `checker@demo.local` and `admin@demo.local`. Have `sample-assets/A04.png` and `A04_v2.png` ready.

Each role lands on its own home page, with its own menu, role label and colour bar: **Maker** (blue) → *My work*, **Checker** (orange) → *Review overview*, **Admin** (violet) → *Dashboard*.

Campaign: **SAVE-2026 "Year-end Savings & Investment 2026"**. Seeded assets: A01 "12-month fixed deposit banner" (Released), A02 "Card cashback social post" (In review, Fail), A04 "Growth Fund investment banner" (v1 Rejected, v2 In review), A05 "5% interest rate ad" (MAS check overridden, Approved, waiting for release), A06 "Growth Fund banner (agency draft)" (In review, prompt injection), A07 "Mobile payments lifestyle photo" (Scoring failed).

| # | Time | Who | Do | Say / point at |
|---|---|---|---|---|
| 1 | 0:00 | — | Show the three windows side by side | Three roles, three interfaces. Each person signs in with their own email; the menu only shows what that role can do |
| 2 | 0:30 | Admin | **Dashboard** → campaign progress → SAVE-2026 → **Members** | The admin creates the campaign, attaches the guideline PDF and adds makers and checkers. Only then can a maker upload |
| 3 | 1:00 | Maker | **My work** → SAVE-2026 → upload `A04.png` named "Growth Fund investment banner" | Upload returns at once; the file goes straight to storage and scoring runs in the background ("check x of 3") |
| 4 | 1:40 | Maker | The version page turns **In review** by itself | Check 03 MAS **Fail**: reason, rule MAS-01, verbatim quote, "quote verified ✓", red box on the artwork |
| 5 | 2:30 | Checker | **Review overview** shows it at the top → open → **Reject** with "Remove the guaranteed-return claim and add a risk warning" | The AI advises, the checker decides. A rejection needs a comment |
| 6 | 3:10 | Maker | **My work** → "Needs your action" shows the checker's comment → **Upload v2** with `A04_v2.png` | v1 stays **Rejected**; nothing is overwritten |
| 7 | 3:50 | Maker | v2 is scored: all 3 checks **Pass** | Asset page → **Compare two versions** |
| 8 | 4:20 | Checker | Open v2 → **Override this check** (brand) with a reason → **Approve** | The override is stored separately; the original AI score is kept. The campaign page shows the override rate per check |
| 9 | 5:00 | Admin | **Dashboard** → "Ready to release" → **Review and release** → **Confirm release** → **Download print file** | The version is locked, with its sha256; the file name carries the campaign code and version number |
| 10 | 5:40 | Admin | **History**, filtered by campaign | Every step — upload, AI scores per check, reject, v2, override, approve, release — with who and when. Nobody can edit or delete it |
| 11 | 6:10 | both@ | Sign in as `both@demo.local` (Maker + Checker): the home page has both sections. Upload a file, try to review it | Blocked: you cannot review your own upload. The database refuses it too (`npm run test:permissions`: 9/9 refused) |
| 12 | 6:40 | — | (If time allows) A07 **Scoring failed** → **Rescore**; or A06 | Retries and timeouts; A06 contains an instruction aimed at the AI and can never Pass |

**Fallback:** if the network or the model API fails during the talk, keep `AI_PROVIDER=mock` (results are labelled `mock-deterministic` and the review page says "Demo scoring mode"), or play the recorded video.

**Recording:** see [video-script.md](video-script.md).
