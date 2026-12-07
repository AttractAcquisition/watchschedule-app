# Feedback widget and referral offer (7 Dec 2026)

Owner request: a bottom-right feedback popup shown to signed-in captains in the app.

## What the captain sees
- A small "Feedback" pill, bottom-right, on Dashboard and Settings (the app zone only).
- It opens a panel with:
  1. **How useful is Watch Schedule?** 1-5.
  2. **How likely are you to recommend it to a friend or colleague?** 1-5.
  3. A free-text box (optional, max 2000 characters).
  4. The offer: **100% off for 2 months (value EUR 100) for every referral, when paid subscriptions begin**, the captain's own referral link (`/signup?ref=CODE`) and a Copy button.
- Both ratings are required to submit. Once submitted the pill is **removed for good**; the referral link stays reachable in Settings > Account ("Refer a colleague").

## Data
- Table `app_feedback` (user_id, vessel_id, usefulness 1-5, recommend 1-5, comment, source `widget` | `whats_new`, created_at). RLS: a user may SELECT only their own rows. **No client INSERT/UPDATE/DELETE**; rows are written only by the security-definer RPC `submit_feedback`, which validates and derives user and vessel from `auth.uid()`.
- "Completed" means the user has at least one row. A second submission is refused (`already_submitted`), so the widget cannot be farmed.
- The same `FeedbackForm` component is reused by the "What's new" popup (source `whats_new`); completing it there also removes the pill.

## Reward
The discount is **not applied anywhere yet**. The referral is recorded by `profiles.referred_by` (see onboarding-referral.md); the credit is applied when Stripe returns. Copy states it is for when paid plans begin.

## Unchanged
Engine, fairness, gate columns, RLS on other tables, determinism.
