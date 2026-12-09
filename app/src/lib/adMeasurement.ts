// The Meta library runs on the public website's origin. It never runs in the
// authenticated app document or receives account, vessel, crew or auth data.
const website = 'https://watchschedule.com'
const hasConsent = () => document.cookie.split('; ').includes('ws_marketing=allow')
const pendingSignup = 'ws.measure.pending-signup'
const inFlight = new Set<string>()
type Conversion = 'CompleteRegistration' | 'FirstWatchScheduleCreated'

function sendOnce(event: Conversion, localId: string) {
  if (!hasConsent() || location.hostname !== 'app.watchschedule.com') return
  const key = 'ws.measure.' + event + '.' + localId
  if (inFlight.has(key)) return
  const stored = localStorage.getItem(key)
  if (stored === 'sent') return
  const id = stored || crypto.randomUUID()
  localStorage.setItem(key, id)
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
      localStorage.setItem(key, 'sent')
      if (event === 'CompleteRegistration' && localStorage.getItem(pendingSignup) === localId)
        localStorage.removeItem(pendingSignup)
    } finally { cleanup() }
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

export function measureVerifiedSignup(user: { id: string; email_confirmed_at?: string } | undefined) {
  try {
    if (user?.email_confirmed_at && localStorage.getItem(pendingSignup) === user.id)
      sendOnce('CompleteRegistration', user.id)
  } catch { /* Registration must work with storage disabled. */ }
}

export function measureFirstSchedule(vesselId: string) {
  try { sendOnce('FirstWatchScheduleCreated', vesselId) } catch { /* Measurement is optional. */ }
}
