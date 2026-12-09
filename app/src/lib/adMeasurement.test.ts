// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://app.watchschedule.com/signup"}
import { afterEach, expect, it } from 'vitest'
import { signupMeasurementData, measureFirstSchedule, measureVerifiedSignup, rememberNewSignup } from './adMeasurement'

const allow = () => { document.cookie = 'ws_marketing=allow; path=/' }
const frame = () => document.querySelector('iframe')
afterEach(() => {
  localStorage.clear()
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
it('counts a matching confirmed signup once and isolates it from the app URL and identity', () => {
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
  expect(localStorage.getItem('ws.measure.CompleteRegistration.captain')).toBe('sent')
})
it('counts only one first schedule per vessel when the success handler repeats', () => {
  allow()
  measureFirstSchedule('vessel')
  measureFirstSchedule('vessel')
  const f = frame()!
  const id = localStorage.getItem('ws.measure.FirstWatchScheduleCreated.vessel')
  dispatchEvent(new MessageEvent('message', { origin: 'https://watchschedule.com', source: f.contentWindow, data: { type: 'ws-measured', id } }))
  measureFirstSchedule('vessel')
  expect(document.querySelectorAll('iframe')).toHaveLength(1)
  expect(localStorage.getItem('ws.measure.FirstWatchScheduleCreated.vessel')).toBe('sent')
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

it('uses the same opaque event ID when a fresh confirmation opens in another consenting browser', () => {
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
  expect(localStorage.getItem('ws.measure.CompleteRegistration.other-browser')).toBe('sent')
})
