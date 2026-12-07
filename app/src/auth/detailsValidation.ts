// Client-side mirror of save_onboarding_details' checks (the RPC is the real gate).
export type DetailsInput = { fullName: string; vesselName: string; phone: string }
export type DetailsErrors = Partial<Record<keyof DetailsInput, string>>

export const cleanName = (s: string) => s.trim().replace(/\s+/g, ' ')
export const cleanPhone = (s: string) => s.replace(/[\s().-]/g, '')

export function validateDetails(v: DetailsInput): DetailsErrors {
  const errors: DetailsErrors = {}
  const name = cleanName(v.fullName)
  if (!/^\S+( \S+)+$/.test(name) || name.length > 120) errors.fullName = 'Enter your name and surname.'
  const vessel = v.vesselName.trim()
  if (vessel.length < 2 || vessel.length > 120) errors.vesselName = 'Enter your vessel name.'
  if (!/^\+?[0-9]{7,15}$/.test(cleanPhone(v.phone))) errors.phone = 'Enter a contact number, with country code if you can (e.g. +27 82 123 4567).'
  return errors
}

/** Turn the RPC's error codes into the product's voice. */
export function detailsServerError(message: string): string {
  if (message.includes('invalid_referral_code')) return "That referral code doesn't match anyone. Check it, or leave it blank."
  if (message.includes('own_referral_code')) return "That's your own referral code — use a colleague's, or leave it blank."
  if (message.includes('invalid_name')) return 'Enter your name and surname.'
  if (message.includes('invalid_vessel_name')) return 'Enter your vessel name.'
  if (message.includes('invalid_phone')) return 'Enter a valid contact number.'
  return "We couldn't save your details. Please try again."
}
