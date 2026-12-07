import { describe, expect, it } from 'vitest'
import { detailsServerError, validateDetails } from './detailsValidation'

const ok = { fullName: 'Alex Smith', vesselName: 'M/Y Serenity', phone: '+27 82 123 4567' }

describe('onboarding details validation', () => {
  it('accepts a complete set, including formatted numbers and double-barrelled surnames', () => {
    expect(validateDetails(ok)).toEqual({})
    expect(validateDetails({ ...ok, fullName: ' Jean   de la Cruz ', phone: '(082) 123-4567' })).toEqual({})
  })
  it('needs a name AND a surname', () => {
    expect(validateDetails({ ...ok, fullName: 'Alex' }).fullName).toBeTruthy()
    expect(validateDetails({ ...ok, fullName: '   ' }).fullName).toBeTruthy()
  })
  it('needs a vessel name and a plausible phone number', () => {
    expect(validateDetails({ ...ok, vesselName: ' ' }).vesselName).toBeTruthy()
    expect(validateDetails({ ...ok, phone: '12ab' }).phone).toBeTruthy()
    expect(validateDetails({ ...ok, phone: '123456' }).phone).toBeTruthy()
    expect(validateDetails({ ...ok, phone: '' }).phone).toBeTruthy()
  })
  it('speaks the RPC errors plainly', () => {
    expect(detailsServerError('invalid_referral_code')).toMatch(/doesn't match/)
    expect(detailsServerError('own_referral_code')).toMatch(/your own/)
    expect(detailsServerError('boom')).toMatch(/try again/)
  })
})
