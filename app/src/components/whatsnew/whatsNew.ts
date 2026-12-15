// "What's new" popup content (docs/whats-new.md). Bump WHATS_NEW_VERSION to
// show a new popup to everyone once; the list is plain data so it is easy to edit.
export const WHATS_NEW_VERSION = '2026-12-07'
export const VESSEL_COUNT = 35
// Full 1080p tutorial, streamed from the public Supabase Storage bucket
// `app-media` (not bundled with the app, so it never slows the page).
// Empty string = the "coming soon" placeholder is shown instead.
export const TUTORIAL_VIDEO_URL = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/app-media/tutorial/watchschedule-onboarding-1080p.mp4`

export const WHATS_NEW_ITEMS: { title: string; body: string }[] = [
  { title: 'Calendar views', body: 'Switch the dashboard between Month, Week, List and By crew. Full crew names are shown instead of initials.' },
  { title: 'Special days and holidays', body: 'Give any day extra weighting so the rota stays fair. Christmas and New Year’s Eve are preset, and you can remove them or add your own.' },
  { title: 'Cleaner printouts', body: 'Special days are shaded like weekends, and leave and gap lines are gone from the printed rota.' },
  { title: 'Refer a colleague', body: 'Your own referral link: 100% off for 2 months (value EUR 100) for every referral, when paid plans begin.' },
  { title: 'Live calendar link', body: 'Subscribe once and your rota stays up to date in Apple Calendar, Outlook or Google Calendar.' },
  { title: 'Add to your calendar', body: 'Download the rota for the whole vessel or one crew member and import it into your calendar.' },
]

const key = (userId: string) => `ws_whatsnew_${userId}`
export const hasSeenWhatsNew = (userId: string): boolean => {
  try { return localStorage.getItem(key(userId)) === WHATS_NEW_VERSION } catch { return false }
}
export const markWhatsNewSeen = (userId: string) => {
  try { localStorage.setItem(key(userId), WHATS_NEW_VERSION) } catch { /* storage blocked */ }
}
