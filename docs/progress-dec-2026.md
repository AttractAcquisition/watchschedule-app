# Progress log — December 2026 additions

Owner: Alex. Updated as work lands. Status: ✅ done · 🟡 built, waiting on something · ⏳ to do.

| # | Item | Status | Branch / notes |
|---|------|--------|----------------|
| 1 | Print view clean-up | ✅ live | `feat/print-cleanup`. Special-day shading is wired in by `feat/special-days`. |
| 5 | Email verification at sign-up | 🟡 code built, **go-live is a to-do** | `feat/email-verification`. See "To do" below. |
| 4 | Referral link + onboarding fields | ✅ live | `feat/onboarding-referral`. Migration `20261207010000` was run against the live database inside a rolled-back transaction: all checks passed, nothing kept. Apply with the merge/deploy. |
| 2 | Special days / holidays + weighting | ✅ live | `feat/special-days` (stacked on `feat/print-cleanup`, so merge the print branch first). Audit gate passed: engine byte-identical with no special days, 138/138 engine tests, 151/151 app tests. Migration `20261207020000` run against the live database in a rolled-back transaction. Default weight 1.5, added on top of weekend/Friday weights. |
| 3 | Feedback widget (bottom right) | ✅ live | Built on `feat/feedback-widget` (stacked on `feat/onboarding-referral`). Migration `20261207030000` validated in a rolled-back run, **not applied**. Reward only recorded via `referred_by`; applied with Stripe later. |
| 8 | "What's new" popup flow | ✅ live | Built on `feat/whats-new` (stacked on `feat/feedback-widget`). Approved list: calendar views, special days, cleaner printouts, refer a colleague, live calendar link, add to calendar. Tutorial video: full 1080p streamed from public Supabase bucket `app-media` (bucket created live; **file upload to `tutorial/watchschedule-onboarding-1080p.mp4` is Alex's to do**). Ship after items 1, 2, 4 are merged so the list is true. |
| 6 | Website social proof | 🟡 | Built on website repo branch `feat/social-proof`: band under the hero, "35+ vessels … within 7 days of launch" and the three quotes (attributed "Early user feedback"). Not merged; merging deploys the site. |
| 7 | Meta Pixel + GA4 | ⏳ **to do** | Blocked on Alex creating the accounts. See "To do" below. |

## To do — email verification go-live (item 5)

Blocked on: **a Resend account** (Alex to create it).

1. Create a Resend account and add + verify the domain `watchschedule.com` (DNS records at the domain host). Sender: `no-reply@watchschedule.com`.
2. In Supabase (project `gvpyknochnntoqsetomk` only) → Authentication → Emails → SMTP Settings: enable custom SMTP with the Resend SMTP details. **Alex enters the SMTP password himself** (Claude may not enter credentials). Claude fills the other fields.
3. Branded confirmation email template (Authentication → Emails → Templates).
4. Merge `feat/email-verification` and deploy, so the new "Check your inbox" screen is live.
5. Turn on Authentication → Sign In / Providers → **Confirm email**.
6. Test with a real sign-up address. Existing 48 accounts are unaffected (all already confirmed); fake-email users are left alone for now, by decision.

Why the order matters: Supabase's built-in sender only reliably reaches team addresses, so turning "Confirm email" on before custom SMTP would lock real new users out.

## To do — Meta Pixel + GA4 on the website (item 7)

Blocked on: **Alex creating the accounts** (needs the email set up first).

1. Create the Meta Pixel and the GA4 property; send Claude the **Pixel ID** and the **GA4 Measurement ID** (`G-XXXXXXX`). These are public IDs, not secrets.
2. Claude adds both to `AttractAcquisition/watch-schedule-website`, behind a cookie-consent banner (users are in the EU and South Africa), so neither fires until consent is given.
3. Check with Meta Pixel Helper and GA4 DebugView on the live site.

## Merge / deploy status (7 Dec) — DONE
- Merged and live on app.watchschedule.com: #32 print clean-up, #34 onboarding + referral, #35 feedback widget, #33 special days, #36 what's-new popup.
- Migrations applied live: `20261207010000` onboarding/referral (48 accounts got unique codes), `20261207030000` app_feedback, `20261207020000` special days (96 preset rows, 48 vessels), `20261207040000` app-media bucket.
- 8 Edge Functions redeployed from `feat/special-days` by Alex via the CLI (generate-schedule, suggest-generation-horizon, override-assignment, import-watch-history, restore-rota, schedule-chat, seed-fairness; calendar-feed with `--no-verify-jwt`). Verified: versions bumped, calendar-feed JWT still off, unauthenticated call refused.
- Tutorial video uploaded to `app-media/tutorial/watchschedule-onboarding-1080p.mp4` (serves ranges).
- Still open: #37 email verification (draft, waiting on Resend), website PR #5 (merging deploys the site), Meta Pixel + GA4 (waiting on accounts).

## Decisions
- 7 Dec: existing users with fake emails — leave for now.
- 7 Dec: special days default weight 1.5; captain can change it per day.
- 7 Dec: migrations are applied at merge/deploy time, by Claude, with Alex's go-ahead.
- 7 Dec: Watch Schedule is edited through the GitHub repo `AttractAcquisition/watchschedule-app`, one branch per item.
