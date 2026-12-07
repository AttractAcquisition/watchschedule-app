import { beforeEach, describe, expect, it } from 'vitest'
import { captureReferralFromUrl, clearStoredReferral, getStoredReferral, referralLink } from './referral'

beforeEach(() => localStorage.clear())

describe('referral capture', () => {
  it('stores a well-formed code from ?ref=, upper-cased', () => {
    expect(captureReferralFromUrl('?ref=abcd2345')).toBe('ABCD2345')
    expect(getStoredReferral()).toBe('ABCD2345')
  })
  it('ignores junk, wrong lengths and look-alike characters', () => {
    for (const s of ['?ref=', '?ref=short', '?ref=ABCD234!', '?ref=ABCD2340', '?ref=ABCDEFGHJ', '?x=1']) {
      expect(captureReferralFromUrl(s)).toBeNull()
    }
    expect(getStoredReferral()).toBe('')
  })
  it('clears once used', () => {
    captureReferralFromUrl('?ref=ABCD2345'); clearStoredReferral()
    expect(getStoredReferral()).toBe('')
  })
  it('builds the shareable signup link', () => {
    expect(referralLink('ABCD2345')).toMatch(/\/signup\?ref=ABCD2345$/)
    expect(referralLink(null)).toBe('')
  })
})
