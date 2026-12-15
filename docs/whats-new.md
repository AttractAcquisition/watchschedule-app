# What's new popup (7 Dec 2026)

Shown once per `WHATS_NEW_VERSION` to a signed-in captain in the app zone (not to accounts under a day old). Content lives in `components/whatsnew/whatsNew.ts`.

1. "Hey Seafarers!" and the approved list (calendar views, special days, cleaner printouts, refer a colleague, live calendar link, add to your calendar) -> Next.
2. Feedback: the same `FeedbackForm` as the bottom-right widget (`source = whats_new`). Skippable. Skipped entirely if the user already left feedback. Completing it removes the bottom-right pill.
3. Tutorial video -> Finish. The full 1080p `watchschedule-onboarding-v4.mp4` (3m41s, 48 MB) is streamed from the public Supabase Storage bucket `app-media` (path `tutorial/watchschedule-onboarding-1080p.mp4`), not bundled with the app; the browser fetches only metadata until play and then ranges through the file. If the file is missing or fails to load, the "coming soon" placeholder shows. Bucket: migration `20261207040000` (public read, no client writes, mp4 only, 50 MB cap).

The account claims each dated release once via claim_whats_new before display. A previous localStorage Finish is silently synced when that browser next opens the app. A failed account check keeps the popup hidden until a later visit.
The list describes items 6-8 only once their branches are merged and deployed.
