import { useDashboardData } from '../Dashboard/useDashboardData'
import { watchConflict } from '../Dashboard/conflicts'
// LeaveManager (C3) — captain-managed DATED per-crew leave in /settings. Leave is
// Charter Mode scoped to one crew member: their booked leave dates are removed from
// THEIR opportunity denominator (standing preserved) and they aren't scheduled then;
// the watch goes to an available crew member. Client-RW, vessel-scoped (the
// crew_members/charter_periods pattern). Soft-cancel ('cancelled' retained but
// ignored by generation). Distinct from the eligibility toggle, which is a blanket
// "unavailable for the next generation" (all dates); leave is dated periods.
// Changes apply on the next regeneration. Tokens only.
//
// 28 Nov 2026 (tester feedback): dates are chosen as ONE range on one calendar
// instead of two separate inputs; the crew member's existing leave is shaded in
// it, an overlap is called out before saving, and a new period is confirmed with
// a toast and briefly highlighted in the list — a second period for the same
// person used to land silently among the others and looked like it hadn't saved.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { AlertTriangle, CalendarOff, Loader2, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthGate'
import type { Database } from '../../types/db'
import { DateRangePicker, formatRange, type DateRange } from '../../components/ui/DateRangePicker'
import { Toast } from '../../components/ui/Toast'

type Leave = Pick<Database['public']['Tables']['crew_leave']['Row'], 'id' | 'crew_member_id' | 'start_date' | 'end_date' | 'label' | 'status'>
type Crew = { id: string; full_name: string }
const fmt = (d: string) => format(parseISO(d), 'd MMM yyyy')

export function LeaveManager() {
  const { profile } = useAuth()
  const vesselId = profile?.vessel_id ?? undefined
  const {data:rota} = useDashboardData(vesselId)
  const qc = useQueryClient()
  const leaveKey = ['crew_leave', vesselId]

  const { data: crew } = useQuery({
    queryKey: ['leave_crew', vesselId],
    enabled: !!vesselId,
    queryFn: async () => (await supabase.from('crew_members').select('id,full_name').eq('vessel_id', vesselId!).order('full_name')).data as Crew[],
  })
  const { data: leave, isLoading } = useQuery({
    queryKey: leaveKey,
    enabled: !!vesselId,
    queryFn: async () => {
      const { data, error } = await supabase.from('crew_leave').select('id,crew_member_id,start_date,end_date,label,status').eq('vessel_id', vesselId!).order('start_date')
      if (error) throw error
      return data as Leave[]
    },
  })

  const form = useRef<HTMLFormElement>(null)
  const [editing, setEditing] = useState<string | null>(null)
  function edit(row?: Leave) {
    setEditing(row?.id ?? null)
    setCrewId(row?.crew_member_id ?? '')
    setRange(row ? { start: row.start_date, end: row.end_date } : {})
    setError(null)
    if (row) form.current?.querySelector('select')?.focus()
  }
  const [crewId, setCrewId] = useState('')
  const [range, setRange] = useState<Partial<DateRange>>({})
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const dismissToast = useCallback(() => setToast(null), [])
  // The highlight outlives the toast slightly, so the eye can find the row.
  useEffect(() => {
    if (!justSaved) return
    const t = window.setTimeout(() => setJustSaved(null), 4000)
    return () => window.clearTimeout(t)
  }, [justSaved])
  const crewName = (id: string) => crew?.find((c) => c.id === id)?.full_name ?? 'crew'
  const invalidate = () => { qc.invalidateQueries({queryKey:['vessel-name',vesselId]}); qc.invalidateQueries({ queryKey: leaveKey }); qc.invalidateQueries({ queryKey: ['dashboard', vesselId] }) }

  // This crew member's booked leave: shaded in the picker, checked for overlap.
  const crewLeave = useMemo(
    () => (leave ?? []).filter((l) => l.id !== editing && l.crew_member_id === crewId && l.status === 'booked').map((l) => ({ start: l.start_date, end: l.end_date })),
    [leave, crewId, editing],
  )
  const overlaps = range.start && range.end
    ? crewLeave.filter((l) => l.start <= range.end! && range.start! <= l.end)
    : []

  const saveM = useMutation({
    mutationFn: async () => {
      const fields = { crew_member_id: crewId, start_date: range.start!, end_date: range.end! }
      const table = supabase.from('crew_leave')
      const query = editing
        ? table.update(fields).eq('id', editing).eq('vessel_id', vesselId!).eq('status', 'booked')
        : table.insert({ ...fields, vessel_id: vesselId! })
      const { data, error } = await query.select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (id) => {
      setToast(`Leave ${editing ? 'updated' : 'added'} for ${crewName(crewId)}: ${formatRange(range.start!, range.end!)}.`)
      setJustSaved(id); setEditing(null); setRange({}); setError(null); invalidate()
    },
    onError: () => setError('Could not save the leave.'),
  })
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'booked' | 'cancelled' }) => { const { error } = await supabase.from('crew_leave').update({ status }).eq('id', id); if (error) throw error },
    onSuccess: invalidate, onError: () => setError('Could not update the leave.'),
  })
  const deleteM = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('crew_leave').delete().eq('id', id); if (error) throw error },
    onSuccess: invalidate, onError: () => setError('Could not delete the leave.'),
  })
  const busy = saveM.isPending || setStatus.isPending || deleteM.isPending
  const canSave = !!crewId && !!range.start && !!range.end && range.end >= range.start

  return (
    <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
      <div className="flex items-center gap-ws-2">
        <CalendarOff className="h-4 w-4 text-ws-gold" strokeWidth={1.5} aria-hidden />
        <div>
          <p className="ws-eyebrow">— Leave</p>
          <h2 className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Crew leave</h2>
        </div>
      </div>
      <p className="mt-ws-2 text-ws-sm text-ws-text-muted">Book dated leave for a crew member — they won't be scheduled those days, and their fairness standing is preserved (the leave days don't count for or against them). For a blanket "off the watch schedule", use the eligibility toggle instead. Applies on the next regeneration.</p>

      {rota?.assignments.filter(a => watchConflict(rota,a) === 'On leave').map(a => <p role="alert" key={a.lane_id+a.watch_date} className="mt-ws-2 text-ws-sm text-ws-alert">{rota.crewById.get(a.crew_id)?.full_name} is on watch during leave on {a.watch_date}. Reassign on the dashboard or regenerate.</p>)}
      <form ref={form} onSubmit={(e) => { e.preventDefault(); if (!busy && canSave) saveM.mutate() }} className="mt-ws-4 flex flex-wrap items-end gap-ws-2 rounded-ws-sm border border-ws-line bg-ws-steel-2 p-ws-3">
        {editing && <p className="basis-full text-ws-sm text-ws-gold">Editing booked leave</p>}
        <fieldset disabled={busy} className="contents">
        <div className="min-w-[10rem] flex-1">
          <label className="block text-ws-xs text-ws-text-muted">Crew member</label>
          <select aria-label="Crew member" value={crewId} onChange={(e) => setCrewId(e.target.value)} className="mt-ws-1 w-full rounded-ws-sm border border-ws-line bg-ws-steel-3 px-ws-2 py-ws-1 text-ws-sm text-ws-text focus:border-ws-gold focus:outline-none">
            <option value="">Select…</option>
            {(crew ?? []).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </select>
        </div>
        <div className="min-w-[14rem] flex-[2]">
          <DateRangePicker key={editing ?? "new"} label="Leave dates" value={range} onChange={setRange} marked={crewLeave} />
        </div>
        <button type="submit" disabled={busy || !canSave} className="flex items-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-3 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold transition-all hover:bg-ws-gold-bright disabled:bg-ws-steel-3 disabled:text-ws-text-faint">
          {saveM.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : editing ? null : <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />} {editing ? "Save changes" : "Add leave"}
        </button>
        {editing && <button type="button" className="px-ws-2 py-ws-2 text-ws-sm text-ws-text" onClick={() => edit()}>Discard changes</button>}
        </fieldset>
        {overlaps.length > 0 && (
          <p className="flex basis-full items-start gap-ws-2 text-ws-xs text-ws-warn">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden />
            <span>Overlaps leave already booked for {crewName(crewId)} ({overlaps.map((o) => formatRange(o.start, o.end)).join('; ')}). You can still save it — the days are simply covered twice.</span>
          </p>
        )}
      </form>

      {error && <p role="alert" className="mt-ws-3 text-ws-sm text-ws-alert">{error}</p>}

      <div className="mt-ws-4 space-y-ws-2">
        {isLoading ? (
          <p className="flex items-center gap-ws-2 text-ws-sm text-ws-text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading leave…</p>
        ) : leave && leave.length > 0 ? (
          leave.map((l) => {
            const cancelled = l.status === 'cancelled'
            const fresh = l.id === justSaved
            return (
              <div key={l.id} className={`flex flex-wrap items-center justify-between gap-ws-3 rounded-ws-sm border bg-ws-steel-2 px-ws-4 py-ws-3 motion-safe:transition-colors motion-safe:duration-700 ${fresh ? 'border-ws-gold shadow-ws-glow-gold' : 'border-ws-line'} ${cancelled ? 'opacity-60' : ''}`}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-ws-2 text-ws-sm font-medium text-ws-text">
                    <span>{crewName(l.crew_member_id)}</span>
                    <span className="font-mono text-ws-xs text-ws-text-muted">{fmt(l.start_date)} – {fmt(l.end_date)}</span>
                    {fresh && <span className="rounded-ws-full border border-ws-gold px-ws-2 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-gold">Saved</span>}
                    {cancelled && <span className="rounded-ws-full border border-ws-line-strong px-ws-2 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">Cancelled</span>}
                  </p>
                </div>
                <div className="flex items-center gap-ws-2">
                  {!cancelled && (
                    <button type="button" disabled={busy || !!editing} onClick={() => edit(l)}
                      aria-label={`Edit leave for ${crewName(l.crew_member_id)} starting ${fmt(l.start_date)}`}
                      className="flex items-center gap-ws-1 px-ws-2 py-ws-1 text-ws-sm text-ws-gold disabled:opacity-50">
                      <Pencil className="h-4 w-4" aria-hidden /> Edit
                    </button>
                  )}
                  {cancelled ? (
                    <button type="button" disabled={busy || !!editing} onClick={() => setStatus.mutate({ id: l.id, status: 'booked' })} className="flex items-center gap-ws-2 rounded-ws-sm border border-ws-line-strong px-ws-3 py-ws-1 text-ws-sm text-ws-text-muted hover:border-ws-gold hover:text-ws-text">
                      <Undo2 className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Restore
                    </button>
                  ) : (
                    <button type="button" disabled={busy || !!editing} onClick={() => setStatus.mutate({ id: l.id, status: 'cancelled' })} className="rounded-ws-sm border border-ws-line-strong px-ws-3 py-ws-1 text-ws-sm text-ws-text-muted hover:border-ws-gold hover:text-ws-text">Cancel</button>
                  )}
                  <button type="button" disabled={busy || !!editing} onClick={() => deleteM.mutate(l.id)} aria-label="Delete leave" className="rounded-ws-sm p-ws-1 text-ws-text-muted transition-all hover:bg-ws-steel-3 hover:text-ws-alert">
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                </div>
              </div>
            )
          })
        ) : (
          <p className="text-ws-sm text-ws-text-faint">No leave booked.</p>
        )}
      </div>
      {toast && <Toast message={toast} onDismiss={dismissToast} duration={4000} />}
    </section>
  )
}
