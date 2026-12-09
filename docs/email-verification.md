# Email verification at sign-up

Approved 7 December 2026. Some sign-ups used addresses that do not exist. Supabase Auth's "Confirm email" makes an account unusable until its owner opens a link sent to the address.

## Behaviour
- **Sign-up** passes `emailRedirectTo` (the app origin, already in `additional_redirect_urls`). With confirmation on, `signUp` returns no session, so the app shows **Check your inbox** with the address, a **Resend email** button (60 s cooldown, `auth.resend({ type: 'signup' })`), "Use a different email" and "Back to sign in".
- **Already-registered address**: with confirmation on, Supabase returns a user with an empty `identities` array instead of an error; the app reports "already registered".
- **Sign-in before verifying** (`Email not confirmed`): a plain message and a resend link.
- With confirmation off (a session is returned) nothing changes.
- The gate is unchanged: no session, no app. RLS stays the real gate; this adds no table or column.

## Existing accounts
Left exactly as they are (decision 7 Dec 2026). At the time of writing all existing users are confirmed. Turning confirmation on affects **new** sign-ups only.

## Dashboard settings (project `gvpyknochnntoqsetomk` only)
Authentication → Sign In / Providers → Email: **Confirm email ON**. Authentication → Emails: branded confirmation template, and **custom SMTP** — Supabase's built-in sender is rate-limited and only for development, so verification mail to real users needs a real sender. SMTP credentials never enter this repo.
