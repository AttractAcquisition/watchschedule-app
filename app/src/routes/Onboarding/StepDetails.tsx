// Onboarding step 0 — Your details (docs/onboarding-referral.md).
// Required: name and surname, vessel name, contact number. Email comes from the
// login. Referral code is optional and pre-filled from a ?ref= link. Saved in
// one RPC; the gate then moves on to Crew.
import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { queryClient } from '../../lib/queryClient'
import { useAuth } from '../../auth/AuthGate'
import { profileQueryKey } from '../../auth/useProfile'
import { detailsServerError, validateDetails, type DetailsErrors } from '../../auth/detailsValidation'
import { clearStoredReferral, getStoredReferral, normaliseReferral } from '../../lib/referral'

const input = 'mt-ws-1 w-full rounded-ws-sm border border-ws-line bg-ws-steel-3 px-ws-3 py-ws-2 text-ws-base text-ws-text placeholder:text-ws-text-faint focus:border-ws-gold focus:outline-none focus:ring-2 focus:ring-ws-gold-ghost'

export default function StepDetails() {
  const { profile, session } = useAuth()
  const userId = session?.user.id
  const [fullName, setFullName] = useState(profile?.full_name ?? '')
  const [vesselName, setVesselName] = useState('')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [referral, setReferral] = useState(() => getStoredReferral())
  const [errors, setErrors] = useState<DetailsErrors>({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const found = validateDetails({ fullName, vesselName, phone })
    setErrors(found)
    setServerError('')
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      const { error } = await supabase.rpc('save_onboarding_details', {
        p_full_name: fullName,
        p_vessel_name: vesselName,
        p_phone: phone,
        p_referral_code: normaliseReferral(referral) || undefined,
      })
      if (error) throw error
      clearStoredReferral()
      await queryClient.invalidateQueries({ queryKey: profileQueryKey(userId) })
    } catch (err) {
      setServerError(detailsServerError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? '')))
    } finally {
      setBusy(false)
    }
  }

  const field = (id: string, label: string, error?: string, required = true) => (
    <label htmlFor={id} className="block text-ws-sm font-medium text-ws-text-muted">
      {label}{required ? '' : ' (optional)'}
      {error && <span role="alert" className="ml-ws-2 font-normal text-ws-alert">{error}</span>}
    </label>
  )

  return (
    <form onSubmit={submit} noValidate className="space-y-ws-4">
      <div>
        <h2 className="font-display text-ws-lg tracking-ws-tight text-ws-offwhite">Tell us about you and your vessel</h2>
        <p className="mt-ws-1 text-ws-sm text-ws-text-muted">So we can look after you and your crew properly.</p>
      </div>
      <div>
        {field('full_name', 'Name and surname', errors.fullName)}
        <input id="full_name" className={input} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Smith" maxLength={120} />
      </div>
      <div>
        {field('vessel_name', 'Vessel name', errors.vesselName)}
        <input id="vessel_name" className={input} value={vesselName} onChange={(e) => setVesselName(e.target.value)} placeholder="M/Y Serenity" maxLength={120} />
      </div>
      <div>
        {field('phone', 'Contact number', errors.phone)}
        <input id="phone" className={input} type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+27 82 123 4567" maxLength={30} />
      </div>
      <div>
        <label htmlFor="login_email" className="block text-ws-sm font-medium text-ws-text-muted">Email</label>
        <input id="login_email" className={`${input} opacity-70`} value={session?.user.email ?? profile?.email ?? ''} readOnly disabled />
      </div>
      <div>
        {field('referral', 'Referral code', undefined, false)}
        <input id="referral" className={`${input} font-mono uppercase`} value={referral} onChange={(e) => setReferral(e.target.value)} placeholder="From a colleague's link" maxLength={16} autoCapitalize="characters" />
      </div>
      {serverError && <p role="alert" className="text-ws-sm text-ws-alert">{serverError}</p>}
      <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 font-ui font-semibold text-ws-text-on-gold transition-all hover:bg-ws-gold-bright disabled:bg-ws-steel-3 disabled:text-ws-text-faint">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        Continue
      </button>
    </form>
  )
}
