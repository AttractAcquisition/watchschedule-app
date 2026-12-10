// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://app.watchschedule.com/signup"}
import { afterEach, expect, it, vi } from 'vitest'
import { signupMeasurementData, measureSignupForm, measureSubmittedSignup, resumeMeasurement, measureFirstSchedule, measureVerifiedSignup, rememberNewSignup } from './adMeasurement'

const allow = () => { document.cookie = 'ws_marketing=allow; path=/' }
const frame = () => document.querySelector('iframe')
afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  document.cookie = 'ws_marketing=; Max-Age=0; path=/'
  document.body.replaceChildren()
})
it('does not load advertising for declined or unverified signups or returning accounts', () => {
  rememberNewSignup('declined')
  measureVerifiedSignup({ id: 'declined', email_confirmed_at: 'today' })
  expect(frame()).toBeNull()
  allow()
  rememberNewSignup('new-user')
  measureVerifiedSignup({ id: 'new-user' })
  measureVerifiedSignup({ id: 'returning', email_confirmed_at: 'today' })
  expect(frame()).toBeNull()
})
it('counts a matching confirmed signup once and isolates it from the app URL and identity', async () => {
  allow()
  rememberNewSignup('captain')
  const user = { id: 'captain', email_confirmed_at: 'today' }
  measureVerifiedSignup(user)
  measureVerifiedSignup(user)
  const f = frame()!
  expect(document.querySelectorAll('iframe')).toHaveLength(1)
  expect(f.src).toBe('https://watchschedule.com/measurement.html')
  expect(f.referrerPolicy).toBe('no-referrer')
  const id = localStorage.getItem('ws.measure.CompleteRegistration.captain')
  const ack = { type: 'ws-measured', id }
  dispatchEvent(new MessageEvent('message', { origin: 'https://other.example', source: f.contentWindow, data: ack }))
  expect(frame()).toBe(f)
  dispatchEvent(new MessageEvent('message', { origin: 'https://watchschedule.com', source: f.contentWindow, data: ack }))
  measureVerifiedSignup(user)
  expect(document.querySelectorAll('iframe')).toHaveLength(1)
  await vi.waitFor(() => expect(localStorage.getItem('ws.measure.CompleteRegistration.captain')).toBe('sent'))
})
it('counts only one first schedule per vessel when the success handler repeats', async () => {
  allow()
  measureFirstSchedule('vessel')
  measureFirstSchedule('vessel')
  const f = frame()!
  const id = localStorage.getItem('ws.measure.FirstWatchScheduleCreated.vessel')
  dispatchEvent(new MessageEvent('message', { origin: 'https://watchschedule.com', source: f.contentWindow, data: { type: 'ws-measured', id } }))
  measureFirstSchedule('vessel')
  expect(document.querySelectorAll('iframe')).toHaveLength(1)
  await vi.waitFor(() => expect(localStorage.getItem('ws.measure.FirstWatchScheduleCreated.vessel')).toBe('sent'))
})

it('stores only validated paid ad identifiers on a consented signup', () => {
  document.cookie = 'ws_paid_visit=120001.120002.120003.ig; path=/'
  expect(signupMeasurementData()).toBeUndefined()
  allow()
  expect(signupMeasurementData()?.ws_paid_attribution).toEqual({
    campaign_id: '120001', ad_set_id: '120002', ad_id: '120003', publisher: 'ig', medium: 'paid_social',
  })
  document.cookie = 'ws_paid_visit=not-an-ad.120002.120003.ig; path=/'
  expect(signupMeasurementData()?.ws_paid_attribution).toBeUndefined()
})

it('uses the same opaque event ID when a fresh confirmation opens in another consenting browser', async () => {
  allow()
  const id = crypto.randomUUID()
  const user = { id: 'other-browser', user_metadata: { ws_registration_event_id: id } }
  measureVerifiedSignup({ ...user, email_confirmed_at: '2020-01-01' })
  expect(frame()).toBeNull()
  measureVerifiedSignup({ ...user, email_confirmed_at: new Date().toISOString() })
  const f = frame()!
  expect(f).not.toBeNull()
  expect(localStorage.getItem('ws.measure.CompleteRegistration.other-browser')).toBe(id)
  dispatchEvent(new MessageEvent('message', { origin: 'https://watchschedule.com', source: f.contentWindow, data: { type: 'ws-measured', id } }))
  await vi.waitFor(() => expect(localStorage.getItem('ws.measure.CompleteRegistration.other-browser')).toBe('sent'))
})


it('retries interrupted form views and submissions using their original IDs', async () => {
  vi.useFakeTimers()
  try {
    allow()
    measureSignupForm()
    measureSubmittedSignup('interrupted')
    const viewId = sessionStorage.getItem('ws.measure.SignupFormViewed.tab')
    const submitId = localStorage.getItem('ws.measure.SignupSubmitted.interrupted')
    expect(viewId).toBeTruthy()
    expect(submitId).toBeTruthy()
    await vi.advanceTimersByTimeAsync(20001)
    expect(frame()).toBeNull()
    resumeMeasurement()
    const frames = Array.from(document.querySelectorAll('iframe'))
    expect(frames).toHaveLength(2)
    for (const f of frames) {
      for (const id of [viewId, submitId]) {
        dispatchEvent(new MessageEvent('message', { origin: 'https://watchschedule.com', source: f.contentWindow,
          data: { type: 'ws-measured', id } }))
      }
    }
    await vi.advanceTimersByTimeAsync(20001)
    resumeMeasurement()
    expect(frame()).toBeNull()
    expect(sessionStorage.getItem('ws.measure.SignupFormViewed.tab')).toBe('sent')
    expect(localStorage.getItem('ws.measure.SignupSubmitted.interrupted')).toBe('sent')
  } finally { vi.useRealTimers() }
})

it('drops expired or declined pending events', () => {
  const key = 'ws.measure.queue.SignupSubmitted.test'
  localStorage.setItem(key, String(Date.now()))
  resumeMeasurement()
  expect(localStorage.getItem(key)).toBeNull()
  allow()
  localStorage.setItem(key, '1')
  resumeMeasurement()
  expect(localStorage.getItem(key)).toBeNull()
  expect(frame()).toBeNull()
})

it('checks the receipt again when another tab wins the delivery lock', async () => {
  allow()
  const key = 'ws.measure.SignupSubmitted.concurrent'
  const request = vi.fn(async (_name: string, deliver: () => Promise<void>) => {
    localStorage.setItem(key, 'sent')
    await deliver()
  })
  vi.stubGlobal('navigator', { locks: { request } })
  try {
    measureSubmittedSignup('concurrent')
    expect(request).toHaveBeenCalledTimes(1)
    await request.mock.results[0].value
    expect(frame()).toBeNull()
    expect(localStorage.getItem('ws.measure.queue.SignupSubmitted.concurrent')).toBeNull()
  } finally { vi.unstubAllGlobals() }
})
