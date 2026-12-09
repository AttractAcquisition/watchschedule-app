// The Meta library runs on the public website's origin. It never runs in the
// authenticated app document or receives account, vessel, crew or auth data.
const website = 'https://watchschedule.com'
const hasConsent = () => marketingChoice() === 'allow'
const pendingSignup = 'ws.measure.pending-signup'
const inFlight = new Set<string>()
type Conversion = 'SignupFormViewed' | 'SignupSubmitted' | 'CompleteRegistration' | 'FirstWatchScheduleCreated'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const production = () => location.hostname === 'app.watchschedule.com'

export function marketingChoice() {
  try { return document.cookie.split('; ').find(c => c.startsWith('ws_marketing='))?.split('=')[1] }
  catch { return undefined }
}

export function setSignupConsent(allow: boolean) {
  if (!production()) return
  document.cookie = `ws_marketing=${allow ? 'allow' : 'deny'}; Domain=watchschedule.com; Path=/; Max-Age=15552000; SameSite=Lax; Secure`
  if (!allow) document.cookie = 'ws_paid_visit=; Domain=watchschedule.com; Path=/; Max-Age=0; SameSite=Lax; Secure'
}

// Signup metadata is reporting data, never an authorization signal.
export function signupMeasurementData() {
  if (!production() || !hasConsent()) return undefined
  try {
    const visit = document.cookie.split('; ').find(c => c.startsWith('ws_paid_visit='))?.slice('ws_paid_visit='.length)
    const match = visit?.match(/^(\d{5,22})\.(\d{5,22})\.(\d{5,22})\.(fb|ig|msg|an|facebook|instagram|threads|unknown)$/)
    return {
      ws_registration_event_id: crypto.randomUUID(),
      ...(match && { ws_paid_attribution: {
        campaign_id: match[1], ad_set_id: match[2], ad_id: match[3], publisher: match[4], medium: 'paid_social',
      } }),
    }
  } catch { return undefined }
}

function sendOnce(event: Conversion, localId: string, stableId?: string, storage: Storage = localStorage) {
  if (!hasConsent() || location.hostname !== 'app.watchschedule.com') return
  const key = 'ws.measure.' + event + '.' + localId
  if (inFlight.has(key)) return
  const stored = storage.getItem(key)
  if (stored === 'sent') return
  const id = stableId || stored || crypto.randomUUID()
  storage.setItem(key, id)
  inFlight.add(key)
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.title = 'Advertising measurement'
  frame.referrerPolicy = 'no-referrer'
  frame.src = website + '/measurement.html'
  function cleanup() {
    clearTimeout(timeout)
    removeEventListener('message', onMessage)
    frame.remove()
    inFlight.delete(key)
  }
  function onMessage(message: MessageEvent) {
    if (message.origin !== website || message.source !== frame.contentWindow ||
        message.data?.type !== 'ws-measured' || message.data.id !== id) return
    try {
      storage.setItem(key, 'sent')
      if (event === 'CompleteRegistration' && localStorage.getItem(pendingSignup) === localId)
        localStorage.removeItem(pendingSignup)
    } finally {
      // fbq has queued the request. Keep its document alive while Meta's
      // library transmits it; the timeout removes the frame afterwards.
      removeEventListener('message', onMessage)
    }
  }
  const timeout = window.setTimeout(cleanup, 20000)
  addEventListener('message', onMessage)
  frame.onload = () => {
    if (hasConsent()) frame.contentWindow?.postMessage({ type: 'ws-measure', event, id }, website)
  }
  document.body.appendChild(frame)
}

export function rememberNewSignup(userId: string) {
  try { if (hasConsent()) localStorage.setItem(pendingSignup, userId) } catch { /* Optional measurement. */ }
}

export function measureSignupForm() {
  try { sendOnce('SignupFormViewed', 'tab', undefined, sessionStorage) } catch { /* Optional measurement. */ }
}

export function measureSubmittedSignup(userId: string) {
  try { sendOnce('SignupSubmitted', userId) } catch { /* Optional measurement. */ }
}

export function measureVerifiedSignup(user: {
  id: string
  email_confirmed_at?: string
  user_metadata?: Record<string, unknown>
} | undefined) {
  try {
    if (!user?.email_confirmed_at || !hasConsent()) return
    const id = user.user_metadata?.ws_registration_event_id
    const age = Date.now() - Date.parse(user.email_confirmed_at)
    // The fresh confirmation and signup nonce also work when the email opens
    // in a different consenting browser. Repeated callbacks share an event ID.
    const marked = typeof id === 'string' && uuid.test(id)
    const pending = localStorage.getItem(pendingSignup) === user.id
    if (pending || (marked && age >= 0 && age < 24 * 60 * 60 * 1000))
      sendOnce('CompleteRegistration', user.id, marked ? id : undefined)
  } catch { /* Registration must work with storage disabled. */ }
}

export function measureFirstSchedule(vesselId: string) {
  try { sendOnce('FirstWatchScheduleCreated', vesselId) } catch { /* Measurement is optional. */ }
}
