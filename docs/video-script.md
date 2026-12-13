# Video script — about 5 minutes

A screen recording of the live app with a spoken English voice-over. Record it **after** resetting the demo data (`npm run db:reset-demo -- --yes`, then `npm run seed -- --allow-remote`), so the numbers on screen are clean.

## Setup

- **Recorder:** Xbox Game Bar (`Win + Alt + R` to start and stop; files go to `Videos\Captures`) or OBS Studio.
- **Screen:** browser at 100 % zoom, full screen (`F11`), notifications off (Windows: Focus assist / Do not disturb).
- **Windows:** one normal and two private windows (`Ctrl+Shift+N`), signed in **before** you start recording as `maker@demo.local`, `checker@demo.local` and `admin@demo.local`. Switch with `Alt+Tab`.
- **Files:** `sample-assets/A04.png` and `sample-assets/A04_v2.png` on the desktop.
- **Tip:** record each scene as its own clip and join them in Clipchamp (built into Windows). A mistake then only costs one scene.

## Scenes

| # | Length | On screen | Voice-over (read this) |
|---|---|---|---|
| 1 | 0:20 | Admin **Dashboard** | "This is Brand Compliance AI. A bank's marketing team uploads artwork, an AI checks it against three sets of rules, a checker decides, and an admin releases it for print. There are three roles, and each one has its own interface." |
| 2 | 0:25 | Admin: campaign progress → SAVE-2026 → **Members** | "The admin creates a campaign with a deadline, attaches the brand guideline, and adds makers and checkers. Roles are given per campaign." |
| 3 | 0:30 | Maker **My work** → SAVE-2026 → upload `A04.png` as "Growth Fund investment banner" | "A maker uploads a new banner. The upload returns immediately; the file goes straight to private storage, and the AI scores it in the background." |
| 4 | 0:40 | Maker: version page turns **In review**; point at Check 03 | "The AI checks foreign logos, the brand guidelines and the MAS advertising rules. Here the MAS check fails. The reason, the rule ID and the exact rule text are shown, and the red box marks where the problem is. The AI may only fail an asset if it quotes the rule word for word; the system verifies that quote." |
| 5 | 0:30 | Checker **Review overview** → open A04 → **Reject** with a comment | "The checker sees what is waiting, nearest deadline first. The AI only advises. The checker rejects it, and a rejection always needs a comment." |
| 6 | 0:35 | Maker **My work** → "Needs your action" → **Upload v2** with `A04_v2.png` → all checks **Pass** | "The maker sees the comment and uploads version two. Version one is kept, never overwritten. The new version passes all three checks." |
| 7 | 0:30 | Checker: open v2 → **Override** one check with a reason → **Approve** | "The checker can override a single check. The reason is stored and the original AI score is kept, so we can see how often people disagree with the model." |
| 8 | 0:30 | Admin **Dashboard** → **Review and release** → **Confirm release** → **Download print file** | "The admin releases the approved version. It is now locked, and the print file carries the campaign code, the version number and its fingerprint, so the printer gets exactly the approved file." |
| 9 | 0:25 | Admin **History** | "Every decision is recorded: who did what, and when. The history cannot be edited or deleted, not even by an admin." |
| 10 | 0:30 | `both@demo.local` tries to review its own upload | "A person who uploaded a version can never approve it, even if they also hold the checker role. This rule lives in the database, so it cannot be bypassed through the API." |
| 11 | 0:15 | Admin **Dashboard** | "Brand Compliance AI: the AI scores and quotes the rule, a person decides, and every decision is recorded. Thank you." |

## After recording

- Export as MP4 (1080p). Keep it under 6 minutes.
- Upload it to the team's Google Drive folder and set sharing to *Anyone with the link → Viewer*.
- Keep a copy on your laptop as the fallback for the live demo.
