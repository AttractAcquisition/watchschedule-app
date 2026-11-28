// RemoveWatches — take the generated watches out of one window, e.g. "remove
// January only" (28 November 2026, docs/calendar-restore.md §Remove a window).
//
// The same three window shapes as the regenerate dialog (weeks ahead, a month,
// a date range) and the same caps: at most 91 days, and a begun window starts
// today because watches already stood are not removed here.
//
// Nothing is deleted. restore-rota writes an EMPTY schedule version over the
// window; the per-date winner rule hands it those days, so they show empty and
// stop counting towards fairness. Generating over the window again simply wins
// it back, and "Undo" drops the empty version so the days return to the plan
// they had. Server-side only: the client never writes a schedule row.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { Loader2, RotateCcw, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthGate'
import { dashboardKey } from '../Dashboard/useDashboardData'
import {
  GenerationWindowPicker, effectiveWindow, monthWindow, todayISO, windowProblem, type GenerationWindow,
} from '../Dashboard/GenerationWindowPicker'

interface Removal { id: string; start_date: string; end_date: string; generated_at: string; rota_snapshot: { removed?: boolean; removed_watches?: number } | null }

const span = (start: string, end: string) => `${format(parseISO(start), 'd MMM')} – ${format(parseISO(end), 'd MMM yyyy')}`

export function RemoveWatches({ cleared }: { cleared: boolean }) {
  const { profile } = useAuth()
  const vesselId = profile?.vessel_id ?? undefined
  const queryClient = useQueryClient()
  const [window_, setWindow] = useState<GenerationWindow>(() => ({ mode: 'month', horizon_weeks: 4, ...monthWindow(todayISO().slice(0, 7)) }))
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const { data: removals } = useQuery({
    queryKey: ['watch_removals', vesselId],
    enabled: !!vesselId,
    queryFn: async () => {
      const { data, error } = await supabase.from('schedules').select('id,start_date,end_date,generated_at,rota_snapshot').eq('vessel_id', vesselId!).order('generated_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as Removal[]).filter((s) => s.rota_snapshot?.removed && s.end_date >= todayISO())
    },
  })

  const problem = windowProblem(window_)
  const target = problem ? null : effectiveWindow(window_)

  async function call(body: Record<string, unknown>, key: string) {
    setBusy(key); setError(null); setNotice(null)
    try {
      const { data, error: fnError } = await supabase.functions.invoke<{ error?: string; removed?: { start: string; end: string; watches: number } }>('restore-rota', { body })
      if (fnError) {
        // A 400 carries the reason in its body; surface it rather than "non-2xx".
        const ctx = (fnError as { context?: Response }).context
        const reason = ctx && typeof ctx.json === 'function' ? await ctx.json().then((b: { error?: string }) => b?.error).catch(() => null) : null
        throw new Error(reason ?? fnError.message)
      }
      if (data?.error) throw new Error(data.error)
      setConfirming(false)
      setNotice(data?.removed
        ? `Removed ${data.removed.watches} watch${data.removed.watches === 1 ? '' : 'es'} from ${span(data.removed.start, data.removed.end)}. Fairness has been recalculated.`
        : 'Removal undone — those watches are back on the calendar.')
      await Promise.all(['watch_removals', 'schedule_history', 'vessel_notices'].map((k) => queryClient.invalidateQueries({ queryKey: [k, vesselId] }))
        .concat(queryClient.invalidateQueries({ queryKey: dashboardKey(vesselId) })))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the rota.')
    } finally { setBusy(null) }
  }

  return <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
    <p className="ws-eyebrow">— Calendar</p>
    <h2 className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Remove watches</h2>
    <p className="mt-ws-2 max-w-2xl text-ws-sm text-ws-text-muted">
      Take the generated watches out of one window — a few weeks, a month, or a date range — and leave the rest of the
      rota as it is. Those days show empty and stop counting towards fairness. Generate over them again whenever you are
      ready, or undo the removal below.
    </p>

    {cleared ? (
      <p className="mt-ws-4 text-ws-sm text-ws-text-muted">The calendar is cleared. Restore it first, then remove the window you no longer want.</p>
    ) : (
      <div className="mt-ws-4 max-w-md">
        <GenerationWindowPicker value={window_} onChange={(w) => { setWindow(w); setNotice(null) }} purpose="remove" />
        <button type="button" disabled={!!problem || !!busy} onClick={() => { setConfirming(true); setNotice(null); setError(null) }}
          className="mt-ws-4 flex items-center gap-ws-2 rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm font-medium text-ws-text transition-colors hover:border-ws-warn hover:text-ws-warn disabled:opacity-60">
          <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Remove these watches
        </button>
      </div>
    )}

    {error && <p role="alert" className="mt-ws-3 text-ws-sm text-ws-alert">{error}</p>}
    {notice && <p role="status" className="mt-ws-3 text-ws-sm text-ws-ok">{notice}</p>}

    {!!removals?.length && (
      <div className="mt-ws-5">
        <p className="text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">Removed</p>
        <ul className="mt-ws-2 space-y-ws-2">
          {removals.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-ws-3 rounded-ws-sm border border-ws-line bg-ws-steel-2 px-ws-4 py-ws-2">
              <span className="text-ws-sm text-ws-text">
                {span(r.start_date, r.end_date)}
                <span className="text-ws-text-muted"> · {r.rota_snapshot?.removed_watches ?? 0} watches · removed {format(parseISO(r.generated_at), 'd MMM, HH:mm')}</span>
              </span>
              <button type="button" disabled={!!busy} onClick={() => call({ action: 'undo_removal', source_schedule_id: r.id }, r.id)}
                className="flex items-center gap-ws-2 rounded-ws-sm px-ws-2 py-ws-1 text-ws-xs text-ws-text-muted transition-colors hover:text-ws-gold disabled:opacity-60">
                {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />} Undo
              </button>
            </li>
          ))}
        </ul>
      </div>
    )}

    {confirming && target && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ws-navy-deep/70 p-ws-5" role="dialog" aria-modal="true" aria-labelledby="remove-watches-title">
      <div className="w-full max-w-md rounded-ws-lg border border-ws-line bg-ws-steel-2 p-ws-5 shadow-ws-lg">
        <p className="ws-eyebrow">— Remove watches</p>
        <h3 id="remove-watches-title" className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Remove every watch from {span(target.start, target.end)}?</h3>
        <p className="mt-ws-3 text-ws-sm text-ws-text-muted">
          Those days empty on the calendar and fairness is recalculated without them. Days outside the window are not
          touched. You can undo this from Settings, or generate the window again.
        </p>
        <div className="mt-ws-5 flex justify-end gap-ws-3">
          <button type="button" onClick={() => setConfirming(false)} disabled={!!busy} className="rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm text-ws-text hover:bg-ws-steel-3">Cancel</button>
          <button type="button" disabled={!!busy} onClick={() => call({ action: 'remove_range', start_date: target.start, end_date: target.end }, 'remove')}
            className="flex items-center gap-ws-2 rounded-ws-sm bg-ws-warn px-ws-4 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold disabled:opacity-60">
            {busy === 'remove' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Remove watches
          </button>
        </div>
      </div>
    </div>}
  </section>
}
