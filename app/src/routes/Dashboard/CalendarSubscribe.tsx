// Live calendar subscription (30 Nov 2026, docs/print-and-export.md §4).
// One link added to Apple Calendar, Outlook or Google Calendar that follows the
// rota by itself: regenerations, manual changes and removed watches all show up
// the next time the app looks (Apple and Outlook every few hours; Google can
// take up to a day — that pace is the calendar app's, not ours).
//
// The link is the key, so it is created on request, can be reset (the old link
// stops working at once) and turned off. Written only through the
// create/revoke_calendar_feed RPCs; the browser can merely read its own links.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Link2, Loader2, RefreshCw } from 'lucide-react'
import { supabase } from '../../lib/supabase'

// Read when a link is built (not at import), so tests can set it.
export const feedUrl = (token: string) => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/calendar-feed/${token}.ics`
/** webcal:// opens the subscribe dialog in Apple Calendar and Outlook. */
export const webcalUrl = (token: string) => feedUrl(token).replace(/^https?:\/\//, 'webcal://')

export function CalendarSubscribe({ vesselId, crewId, crewName }: { vesselId: string | undefined; crewId: string | null; crewName: string | null }) {
  const queryClient = useQueryClient()
  const key = ['calendar_feeds', vesselId]
  const { data: feeds } = useQuery({
    queryKey: key,
    enabled: !!vesselId,
    queryFn: async () => {
      const { data, error } = await supabase.from('calendar_feeds').select('token,crew_id,last_fetched_at').eq('vessel_id', vesselId!)
      if (error) throw error
      return data ?? []
    },
  })
  const feed = (feeds ?? []).find((f) => (f.crew_id ?? null) === crewId) ?? null
  const [busy, setBusy] = useState<'create' | 'reset' | 'off' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  async function run(kind: 'create' | 'reset' | 'off') {
    setBusy(kind); setError(null); setConfirmReset(false)
    try {
      const { error: e } = kind === 'off'
        ? await supabase.rpc('revoke_calendar_feed', { p_crew: crewId })
        : await supabase.rpc('create_calendar_feed', { p_crew: crewId })
      if (e) throw e
      await queryClient.invalidateQueries({ queryKey: key })
    } catch (err) {
      setError(err && typeof err === 'object' && 'message' in err ? String(err.message) : 'Could not change the link.')
    } finally { setBusy(null) }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
    catch { setError('Copy failed — select the link and copy it by hand.') }
  }

  const who = crewName ? `${crewName}’s watches` : 'the whole vessel'
  const btn = 'flex items-center justify-center gap-ws-2 rounded-ws-sm border border-ws-line-strong px-ws-3 py-ws-2 text-ws-xs font-medium text-ws-text transition-colors hover:border-ws-gold hover:text-ws-gold disabled:opacity-60'

  return (
    <section className="mt-ws-5 border-t border-ws-line pt-ws-4" aria-labelledby="subscribe-title">
      <p id="subscribe-title" className="flex items-center gap-ws-2 text-ws-sm font-semibold text-ws-offwhite">
        <Link2 className="h-4 w-4 text-ws-gold" strokeWidth={1.5} aria-hidden /> Or subscribe — keeps itself up to date
      </p>
      <p className="mt-ws-1 text-ws-xs text-ws-text-muted">
        A private link for {who}. Your calendar app re-checks it by itself — Apple and Outlook every few hours, Google within a day —
        so regenerations and changes follow automatically. Anyone with the link can see this rota; reset it to cut off an old one.
      </p>
      {error && <p role="alert" className="mt-ws-2 text-ws-xs text-ws-alert">{error}</p>}

      {!feed ? (
        <button type="button" onClick={() => run('create')} disabled={!!busy || !vesselId} className={`${btn} mt-ws-3`}>
          {busy === 'create' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />}
          Create subscription link
        </button>
      ) : (
        <>
          <input readOnly value={feedUrl(feed.token)} aria-label="Subscription link" onFocus={(e) => e.currentTarget.select()}
            className="mt-ws-3 w-full rounded-ws-sm border border-ws-line-strong bg-ws-navy-deep px-ws-3 py-ws-2 font-mono text-ws-xs text-ws-text" />
          <div className="mt-ws-2 grid gap-ws-2 sm:grid-cols-2">
            <a href={webcalUrl(feed.token)} className={btn}>Subscribe in Apple Calendar / Outlook</a>
            <button type="button" onClick={() => copy(feedUrl(feed.token))} className={btn}>
              {copied ? <Check className="h-3.5 w-3.5 text-ws-ok" aria-hidden /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />}
              {copied ? 'Copied' : 'Copy link (for Google)'}
            </button>
          </div>
          <p className="mt-ws-2 text-ws-xs text-ws-text-faint">
            Google Calendar: on a computer, Other calendars → + → From URL, then paste the link.
            {feed.last_fetched_at ? ` Last fetched by a calendar ${new Date(feed.last_fetched_at).toLocaleString()}.` : ' Not fetched by a calendar yet.'}
          </p>
          <div className="mt-ws-2 flex flex-wrap gap-ws-3 text-ws-xs">
            {confirmReset ? (
              <span className="flex items-center gap-ws-2 text-ws-text-muted">
                The old link stops working.
                <button type="button" onClick={() => run('reset')} disabled={!!busy} className="font-medium text-ws-warn hover:underline">Reset link</button>
                <button type="button" onClick={() => setConfirmReset(false)} className="text-ws-text-muted hover:underline">Cancel</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmReset(true)} disabled={!!busy} className="flex items-center gap-ws-1 text-ws-text-muted hover:text-ws-gold">
                {busy === 'reset' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCw className="h-3 w-3" strokeWidth={1.5} aria-hidden />} Reset link…
              </button>
            )}
            <button type="button" onClick={() => run('off')} disabled={!!busy} className="text-ws-text-muted hover:text-ws-alert">
              {busy === 'off' ? 'Turning off…' : 'Turn off'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
