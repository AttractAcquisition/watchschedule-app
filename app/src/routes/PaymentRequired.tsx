// /payment-required — "Setting up your account" (28 November 2026).
//
// Watch Schedule is free. Every new account is created active on the top plan
// (migration 20261128030000_free_plan.sql), so the gate should never route a
// user here; the plan picker and Stripe checkout that used to live on this page
// are gone. It remains as a safety net: if a profile is ever read before it is
// active, this screen watches the caller's profile (Realtime + a 2s poll) and
// moves them on to onboarding the moment it is, instead of showing prices.
// /payment-processing — Stripe's old return URL — renders the same screen.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Anchor, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { useAuth } from '../auth/AuthGate'
import { profileQueryKey } from '../auth/useProfile'

const TIMEOUT_MS = 30_000
const POLL_MS = 2_000

export default function PaymentRequired() {
  const { session, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const userId = session?.user?.id
  const [timedOut, setTimedOut] = useState(false)

  useEffect(() => {
    if (profile?.payment_status === 'active') navigate('/onboarding', { replace: true })
  }, [profile?.payment_status, navigate])

  useEffect(() => {
    if (!userId) return
    const refreshProfile = () => queryClient.invalidateQueries({ queryKey: profileQueryKey(userId) })
    const channel = supabase
      .channel(`account-setup:${userId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }, refreshProfile)
      .subscribe()
    refreshProfile()
    const poll = window.setInterval(refreshProfile, POLL_MS)
    const timeout = window.setTimeout(() => setTimedOut(true), TIMEOUT_MS)
    return () => { supabase.removeChannel(channel); window.clearInterval(poll); window.clearTimeout(timeout) }
  }, [userId])

  return (
    <main className="flex min-h-full items-center justify-center bg-ws-navy-deep p-ws-5">
      <div className="w-full max-w-md rounded-ws-lg border border-ws-line bg-ws-steel p-ws-6 text-center shadow-ws-lg">
        <div className="flex items-center justify-center gap-ws-2">
          <Anchor className="h-5 w-5 text-ws-gold" strokeWidth={1.5} aria-hidden />
          <span className="font-display text-ws-md font-semibold tracking-ws-tight text-ws-offwhite">WatchSchedule</span>
        </div>
        <p className="ws-eyebrow mt-ws-5">— Free · everything included</p>
        <h1 className="mt-ws-2 flex items-center justify-center gap-ws-2 font-display text-ws-lg tracking-ws-tight text-ws-offwhite">
          {!timedOut && <Loader2 className="h-5 w-5 animate-spin text-ws-gold" aria-hidden />}
          Setting up your account…
        </h1>
        {!timedOut ? (
          <p className="mt-ws-3 text-ws-base text-ws-text-muted">Watch Schedule is free — there's nothing to pay. You'll be taken to set up your vessel in a moment.</p>
        ) : (
          <>
            <p className="mt-ws-3 text-ws-base text-ws-text-muted">This is taking longer than it should. Refresh the page, or sign out and back in. If it persists, use the contact form on watchschedule.com and we'll sort it out.</p>
            <div className="mt-ws-5 flex justify-center gap-ws-3">
              <button type="button" onClick={() => window.location.reload()} className="rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold hover:bg-ws-gold-bright">Refresh</button>
              <button type="button" onClick={() => void signOut()} className="rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm text-ws-text-muted hover:text-ws-text">Sign out</button>
            </div>
          </>
        )}
      </div>
    </main>
  )
}
