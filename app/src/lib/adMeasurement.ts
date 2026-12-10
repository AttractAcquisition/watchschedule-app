// The Meta library runs on the public website's origin. It never runs in the
// authenticated app document or receives account, vessel, crew or auth data.
const website = 'https://watchschedule.com'
const hasConsent = () => marketingChoice() === 'allow'
const pendingSignup = 'ws.measure.pending-signup'
const inFlight = new Set<string>()
const queuePrefix = 'ws.measure.queue.'
const maxAge = 24 * 60 * 60 * 1000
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
  if (!allow) {
    document.cookie = 'ws_paid_visit=; Domain=watchschedule.com; Path=/; Max-Age=0; SameSite=Lax; Secure'
    resumeMeasurement() // Discard pending deliveries after withdrawal.
  }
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
  if (storage.getItem(key) === 'sent' || inFlight.has(key)) return
  const queueKey = queuePrefix + event + '.' + localId
  const queuedAt = Number(storage.getItem(queueKey)) || Date.now()
  if (stableId) storage.setItem(key, stableId)
  storage.setItem(queueKey, String(queuedAt))
  inFlight.add(key)

  async function deliver() {
    if (!hasConsent() || !storage.getItem(queueKey) || Date.now() - queuedAt >= maxAge || storage.getItem(key) === 'sent') {
      storage.removeItem(queueKey)
      return
    }
    // Read after acquiring the lock: another tab may already have sent it.
    const id = stableId || storage.getItem(key) || crypto.randomUUID()
    storage.setItem(key, id)
    const queued = await dispatchToFrame(event, id)
    if (queued) {
      storage.setItem(key, 'sent')
      storage.removeItem(queueKey)
      if (event === 'CompleteRegistration' && localStorage.getItem(pendingSignup) === localId)
        localStorage.removeItem(pendingSignup)
    }
  }
  // Release on dispatch acknowledgement or timeout. Closing a tab also releases its Web Lock.
  const attempt = navigator.locks ? navigator.locks.request(key, deliver) : deliver()
  void attempt.catch(() => { /* The next visit can retry with the same event ID. */ })
    .finally(() => inFlight.delete(key))
}

// An acknowledgement means the Pixel queued the event. Only Events Manager confirms receipt.
function dispatchToFrame(event: Conversion, id: string): Promise<boolean> {
  return new Promise(resolve => {
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.title = 'Advertising measurement'
    frame.referrerPolicy = 'no-referrer'
    frame.src = website + '/measurement.html'
    function onMessage(message: MessageEvent) {
      if (message.origin !== website || message.source !== frame.contentWindow ||
          message.data?.type !== 'ws-measured' || message.data.id !== id) return
      removeEventListener('message', onMessage)
      resolve(true)
    }
    window.setTimeout(() => {
      removeEventListener('message', onMessage)
      frame.remove()
      resolve(false)
    }, 20000)
    addEventListener('message', onMessage)
    frame.onload = () => {
      if (hasConsent()) frame.contentWindow?.postMessage({ type: 'ws-measure', event, id }, website)
    }
    document.body.appendChild(frame)
  })
}

const queuedEvent = /^(SignupFormViewed|SignupSubmitted|CompleteRegistration|FirstWatchScheduleCreated)\.(.+)$/
export function resumeMeasurement() {
  if (!production()) return
  try {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage).filter(key => key.startsWith(queuePrefix))) {
        const match = key.slice(queuePrefix.length).match(queuedEvent)
        const created = Number(storage.getItem(key))
        if (!match || !hasConsent() || !created || Date.now() - created >= maxAge) {
          storage.removeItem(key)
          continue
        }
        sendOnce(match[1] as Conversion, match[2], undefined, storage)
      }
    }
  } catch { /* Advertising storage is optional. */ }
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
