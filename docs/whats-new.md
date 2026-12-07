# What's new popup (7 Dec 2026)

Shown once per `WHATS_NEW_VERSION` to a signed-in captain in the app zone (not to accounts under a day old). Content lives in `components/whatsnew/whatsNew.ts`.

1. "Hey Seafarers!" and the approved list (calendar views, special days, cleaner printouts, refer a colleague, live calendar link, add to your calendar) -> Next.
2. Feedback: the same `FeedbackForm` as the bottom-right widget (`source = whats_new`). Skippable. Skipped entirely if the user already left feedback. Completing it removes the bottom-right pill.
3. Tutorial video -> Finish. The supplied `watchschedule-onboarding-v4.mp4` (3m41s, 1080p, 48 MB) is re-encoded to a 720p web copy (~9 MB) at `app/public/tutorial/watchschedule-onboarding.mp4`; `TUTORIAL_VIDEO_URL` points at it (empty would show a placeholder).

"Seen" is kept per user in localStorage (no migration). "35 vessels" is a fixed number in `whatsNew.ts`.
The list describes items 6-8 only once their branches are merged and deployed.
