// Shared feedback form (docs/feedback-widget.md): two 1-5 ratings, a comment,
// the referral offer and the captain's link. Used by the bottom-right widget
// and the "What's new" popup. Submitting is via the submit_feedback RPC.
import { useState, type FormEvent } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { queryClient } from '../../lib/queryClient'
import { useAuth } from '../../auth/AuthGate'
import { referralLink } from '../../lib/referral'
import { feedbackKey } from './useFeedbackDone'

export const REFERRAL_OFFER =
  '100% off for 2 months (value EUR 100) for every referral, when paid subscriptions begin.'

function Rating({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="text-ws-sm font-medium text-ws-text-muted">{label}</legend>
      <div className="mt-ws-1 flex gap-ws-2" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} of 5`}
            onClick={() => onChange(n)}
            className={`h-9 w-9 rounded-ws-sm border text-ws-sm font-medium ${
              value === n ? 'border-ws-gold bg-ws-gold text-ws-navy-deep' : 'border-ws-line bg-ws-steel-3 text-ws-text hover:border-ws-gold'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-ws-1 flex justify-between text-ws-xs text-ws-text-faint"><span>Not at all</span><span>Very</span></div>
    </fieldset>
  )
}

export function ReferralBlock() {
  const { profile } = useAuth()
  const link = referralLink(profile?.referral_code)
  const [copied, setCopied] = useState(false)
  if (!link) return null
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked */ }
  }
  return (
    <div className="rounded-ws-sm border border-ws-line bg-ws-steel-3 p-ws-3">
      <p className="text-ws-sm text-ws-text">{REFERRAL_OFFER}</p>
      <p className="mt-ws-1 text-ws-xs text-ws-text-faint">Share your link with a colleague. The credit is recorded when they sign up and applied when paid plans begin.</p>
      <div className="mt-ws-2 flex items-center gap-ws-2">
        <input readOnly aria-label="Your referral link" value={link} onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-ws-sm border border-ws-line bg-ws-navy-deep px-ws-2 py-ws-1 text-ws-xs text-ws-text" />
        <button type="button" onClick={copy} className="inline-flex items-center gap-ws-1 rounded-ws-sm border border-ws-gold px-ws-2 py-ws-1 text-ws-xs text-ws-gold">
          {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

export function FeedbackForm({ source = 'widget', onDone, withReferral = true }: {
  source?: 'widget' | 'whats_new'; onDone?: () => void; withReferral?: boolean
}) {
  const userId = useAuth().session?.user.id
  const [useful, setUseful] = useState(0)
  const [recommend, setRecommend] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!useful || !recommend) { setError('Please give both ratings.'); return }
    setBusy(true); setError('')
    const { error: err } = await supabase.rpc('submit_feedback', {
      p_usefulness: useful, p_recommend: recommend, p_comment: comment.trim() || undefined, p_source: source,
    })
    setBusy(false)
    // already_submitted means it is done as far as the UI is concerned.
    if (err && !/already_submitted/.test(err.message)) { setError('Could not send your feedback. Please try again.'); return }
    queryClient.setQueryData(feedbackKey(userId), true)
    onDone?.()
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-ws-3">
      <Rating label="How useful is Watch Schedule to you?" value={useful} onChange={setUseful} />
      <Rating label="How likely are you to recommend it to a friend or colleague?" value={recommend} onChange={setRecommend} />
      <label htmlFor="fb_comment" className="block text-ws-sm font-medium text-ws-text-muted">
        Anything we should improve or add? (optional)
        <textarea id="fb_comment" value={comment} maxLength={2000} rows={3} onChange={(e) => setComment(e.target.value)}
          className="mt-ws-1 w-full rounded-ws-sm border border-ws-line bg-ws-steel-3 px-ws-3 py-ws-2 text-ws-base text-ws-text focus:border-ws-gold focus:outline-none" />
      </label>
      {withReferral && <ReferralBlock />}
      {error && <p role="alert" className="text-ws-sm text-ws-alert">{error}</p>}
      <button type="submit" disabled={busy}
        className="inline-flex w-full items-center justify-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 font-medium text-ws-navy-deep disabled:opacity-60">
        {busy && <Loader2 size={16} className="animate-spin" />}Send feedback
      </button>
    </form>
  )
}
