# Onboarding details and referrals

Approved 7 December 2026.

## What the captain gives at sign-up
A new first onboarding step, **Your details**, before Crew / Settings / Generate. Required: **name and surname**, **vessel name**, **contact number**. The **email** is shown from the login (read-only). **Referral code** is optional and pre-filled from a `?ref=CODE` link.

## Data
`profiles` gains `phone`, `referral_code` (unique, own code, issued to every account), `referred_by` (the referrer's profile id) and `details_completed_at`. The vessel name is the existing `vessels.name`; the name is the existing `profiles.full_name`.

- **Every account has a referral code**: issued by `handle_new_user` for new sign-ups, backfilled for existing ones. 8 characters from an alphabet without look-alikes (no 0/O/1/I).
- **Referral link**: `https://app.watchschedule.com/signup?ref=CODE`.
- **Capture**: `/signup?ref=` (or any page with `?ref=`) stores the code in the browser (`localStorage`, best-effort); the details step pre-fills it and clears it once saved.
- **Written only by the RPC `save_onboarding_details(full_name, vessel_name, phone, referral_code)`**: validates server-side, writes profile + vessel name, sets `details_completed_at`, and sets `referred_by` from the code. `referral_code`, `referred_by` and `details_completed_at` are guarded against direct client writes by the transaction-local flag `app.profile_details_rpc` (same pattern as `set_watch_mode`), because referrals will carry a reward.
- A code that does not exist is refused (`invalid_referral_code`); a user's own code is refused (`own_referral_code`). `referred_by` is set once and never overwritten.
- Validation: name needs at least two words; vessel name 2–120 characters; phone 7–15 digits, optional leading `+`, spaces/dashes/brackets ignored.

## Not in scope here
The reward itself (100% off two months per referral when paid plans return) is recorded by `referred_by` and applied later, with Stripe. Existing accounts are not asked for these details in onboarding; the feedback widget (separate item) gives them their referral link.

RLS, tenant isolation and the gate are unchanged: this adds columns, one RPC and one guard trigger on `profiles`.
