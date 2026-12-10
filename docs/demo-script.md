# Demo script — target 7 minutes

**Before you start:** run `npm run db:reset-demo -- --yes` and `npm run seed -- --allow-remote` for clean data (or use the deployed app). Open three browser windows (one normal + two private) signed in as
`maker@demo.local`, `checker@demo.local`, `admin@demo.local`. Have `sample-assets/A04.png` and `A04_v2.png` ready.

Campaign: **SAVE-2026 "Year-end Savings & Investment 2026"**. Seeded assets: A01 "12-month fixed deposit banner" (Released), A02 "Card cashback social post" (In review, Fail), A05 "5% interest rate ad" (In review, Needs review), A07 "Mobile payments lifestyle photo" (Scoring failed).

| # | Time | Who | Do | Say / point at |
|---|---|---|---|---|
| 1 | 0:00 | — | Open **Campaigns** → SAVE-2026 | The problem: wrong file at the printer, ads breaching MAS rules. 4 steps, 3 roles. Status counts at the top |
| 2 | 0:40 | Maker | Upload `A04.png` named "Growth Fund investment banner" | Upload returns at once; scoring runs in the background. Point at "AI is scoring: check x of 3" |
| 3 | 1:20 | Maker | The version page turns **In review** by itself | Check 03 MAS **Fail**: reason, rule MAS-01, verbatim quote, "quote verified ✓", red box on the artwork |
| 4 | 2:10 | Checker | **Review queue** → open A04 → **Reject** with "Remove the guaranteed-return claim and add a risk warning" | The AI advises, the checker decides. The comment is required |
| 5 | 2:50 | Maker | 🔔 notification and the red comment on the asset page → **Upload new version** with `A04_v2.png` | v1 stays **Rejected**; nothing is overwritten |
| 6 | 3:30 | Maker | v2 is scored: all 3 checks **Pass** | Show **Compare two versions** on the asset page |
| 7 | 4:00 | Checker | Open v2 → **Override this check** (brand) with a reason → **Approve** | The override is stored separately; the original AI score is kept |
| 8 | 4:40 | Admin | **Release queue** → open v2 → **Confirm release** → **Download print file** | The version is locked, with its sha256; the file name carries the campaign code and version number |
| 9 | 5:20 | Admin | **History**, filtered by campaign | Every step: upload, AI scores per check, reject, v2, override, approve, release — who and when |
| 10 | 6:00 | both@ | Sign in as `both@demo.local` (Maker + Checker), upload a file, try to review it | The page says you cannot review your own upload; the API returns 403 (screenshot from `npm run test:permissions`) |
| 11 | 6:30 | — | (If time allows) open A07 in **Scoring failed** → **Rescore**; or show A06 | Retries and timeouts; A06 contains an instruction aimed at the AI and can never Pass |

**Fallback:** if the network or the model API fails during the talk, keep `AI_PROVIDER=mock` (results are labelled `mock-deterministic` and the review page says "Demo scoring mode"), or play the recorded video.

**Recording:** Xbox Game Bar (`Win + Alt + R`) or OBS; record the 11 steps above and add captions at steps 3, 7, 9 and 10.
