// Referral links: https://app.watchschedule.com/signup?ref=CODE
// The code is kept in the browser from the first visit until the onboarding
// details step saves it. Best-effort: storage can be blocked or empty, and a
// missing code only means the referral field starts blank.
import { appOrigin } from './appUrl'

const KEY = 'ws_ref'
export const REFERRAL_PATTERN = /^[A-Z2-9]{8}$/

export const normaliseReferral = (raw: string | null | undefined) => (raw ?? '').trim().toUpperCase()

export function referralLink(code: string | null | undefined): string {
  return code ? `${appOrigin}/signup?ref=${encodeURIComponent(code)}` : ''
}

/** Store a well-formed `?ref=` code, if the current URL carries one. */
export function captureReferralFromUrl(search: string = window.location.search): string | null {
  const code = normaliseReferral(new URLSearchParams(search).get('ref'))
  if (!REFERRAL_PATTERN.test(code)) return null
  try { localStorage.setItem(KEY, code) } catch { /* storage unavailable */ }
  return code
}

export function getStoredReferral(): string {
  try { return localStorage.getItem(KEY) ?? '' } catch { return '' }
}

export function clearStoredReferral() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
