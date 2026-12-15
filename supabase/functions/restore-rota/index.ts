// restore-rota — clear the calendar, put it back, or make an older generation
// live again (docs/calendar-restore.md).
//
// Four operations that share a shape: set some rota state, then rewrite
// fairness from the ordinary replay. Nothing here deletes a watch — a clear is
// a reversible marker, a restore COPIES a version forward rather than
// rewriting an old row's timestamp to win the per-date winner rule, and a
// removal (28 Nov 2026) writes an EMPTY version over one window so it owns
// those days with nothing on them.
//
// Invariants kept: vessel_id re-derived from the JWT; the schedule and fairness
// tables written only through the service-role RPC; fairness is the ordinary
// replay (rota_data + rota_v2), never a second formula.
import { handlePreflight, json } from '../_shared/cors.ts'
import { rotaContext, loadRotaInputs, loadGlobalBase, visibleVersions, validISODate, type RotaPatch } from '../_shared/rota_data.ts'
import { globalScores, versionOwner, type HistoricalAssignment, type ScheduleVersion } from '../_shared/rota_v2.ts'
import { removalWindow } from '../_shared/remove_range.ts'
import { FAR_FUTURE } from '../_shared/manual_override.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Action = 'clear_calendar' | 'restore_calendar' | 'restore_version' | 'remove_range' | 'undo_removal'

Deno.serve(async req => {
  const pre = handlePreflight(req)
  if (pre) return pre
  try {
    const { admin, vesselId, revision } = await rotaContext(req)
    const body = await req.json().catch(() => ({})) as { action?: Action; source_schedule_id?: string; start_date?: string; end_date?: string }
    const action = body.action
    if (action !== 'clear_calendar' && action !== 'restore_calendar' && action !== 'restore_version' && action !== 'remove_range' && action !== 'undo_removal') {
      throw new Error('Unknown action.')
    }

    const source = body.source_schedule_id ?? ''
    // remove_range: which days, and how many watches they hold right now.
    let removal: { start: string; end: string; watches: number } | null = null
    if (action === 'undo_removal') {
      if (!UUID.test(source)) throw new Error('Pick a removal to undo.')
      const { data: v, error } = await admin.from('schedules').select('id,rota_snapshot').eq('vessel_id', vesselId).eq('id', source).maybeSingle()
      if (error) throw error
      if (!(v?.rota_snapshot as { removed?: boolean } | null)?.removed) throw new Error('That is not a removal on this vessel.')
    }
    if (action === 'remove_range') {
      const start = String(body.start_date ?? ''), end = String(body.end_date ?? '')
      if (!validISODate(start) || !validISODate(end)) throw new Error('Choose a valid window to remove.')
      const window = removalWindow(start, end, new Date().toISOString().slice(0, 10))
      if ('error' in window) throw new Error(window.error)
      // A clear marker only hides generations made BEFORE it; anything generated
      // since is on the calendar, so a removal works behind a marker too. It
      // counts and removes only visible watches (visibleVersions below), and the
      // empty version it writes is newer than the marker, so it is visible.
      const [{ data: schedRows, error: se }, { data: rows, error: ae }] = await Promise.all([
        admin.from('schedules').select('id,start_date,end_date,generated_at').eq('vessel_id', vesselId),
        admin.from('watch_assignments').select('schedule_id,watch_date').eq('vessel_id', vesselId).gte('watch_date', window.start).lte('watch_date', window.end),
      ])
      if (se) throw se
      if (ae) throw ae
      const owner = versionOwner(await visibleVersions(admin, vesselId, (schedRows ?? []) as ScheduleVersion[]))
      const watches = ((rows ?? []) as { schedule_id: string; watch_date: string }[]).filter(r => owner(r.watch_date) === r.schedule_id).length
      if (watches === 0) throw new Error('There are no watches in that window to remove.')
      removal = { ...window, watches }
    }

    if (action === 'restore_version') {
      if (!UUID.test(source)) throw new Error('Pick a schedule version to restore.')
      const { data: version, error } = await admin.from('schedules')
        .select('id,start_date,end_date,is_current').eq('vessel_id', vesselId).eq('id', source).maybeSingle()
      if (error) throw error
      if (!version) throw new Error('That schedule version is not on this vessel.')
      if (version.is_current) throw new Error('That version is already the live schedule.')
    }

    // Fairness after the change. A clear leaves nothing to score, so the plan
    // carries no scores and the RPC empties the table instead.
    let scores: unknown[] = []
    let estimated = false
    if (action !== 'clear_calendar') {
      const inputs = await loadRotaInputs(admin, vesselId)
      // Both restores lift the clear marker, so the replay prices the rota it
      // is about to produce rather than the empty one the marker still
      // describes. Nothing is written until the RPC runs. A removal never runs
      // behind a clear (refused above), so it leaves the marker alone.
      const patch: RotaPatch = action === 'remove_range' || action === 'undo_removal' ? {} : { liftCalendarClear: true }
      if (action === 'undo_removal') {
        // Price the rota without the removal: its days fall back to whatever
        // owned them before.
        patch.versions = existing => existing.filter(v => v.id !== source)
      }
      if (removal) {
        // Price the empty version before it exists: it owns the window, so the
        // replay drops every watch and opportunity inside it.
        const r = removal
        patch.versions = existing => [
          ...existing,
          { id: 'pending-removal', start_date: r.start, end_date: r.end, generated_at: new Date().toISOString(), rota_snapshot: { opportunities: [] } } as ScheduleVersion,
        ]
      }
      if (action === 'restore_version') {
        // Price the copy before it exists: the restored version is about to own
        // its dates, so the replay needs its rows under a pending id.
        const [{ data: rows, error: re }, { data: v, error: se }] = await Promise.all([
          admin.from('watch_assignments').select('lane_id,crew_id,watch_date,day_type,is_friday').eq('schedule_id', source).eq('vessel_id', vesselId),
          admin.from('schedules').select('start_date,end_date,rota_snapshot').eq('id', source).single(),
        ])
        if (re) throw re
        if (se) throw se
        const pending = 'pending-restore'
        patch.versions = existing => [
          ...existing,
          { id: pending, rota_snapshot: v.rota_snapshot, start_date: v.start_date, end_date: v.end_date, generated_at: new Date().toISOString() },
        ]
        patch.assignments = existing => [
          ...existing,
          ...((rows ?? []) as Omit<HistoricalAssignment, 'schedule_id'>[]).map(r => ({ ...r, schedule_id: pending })),
        ]
      }
      const base = await loadGlobalBase(admin, vesselId, FAR_FUTURE, inputs, patch)
      const participants = [...new Set(
        inputs.lanes.flatMap(l => inputs.crew.filter(c => c.eligible && c.department && l.departments.includes(c.department)).map(c => c.id)),
      )]
      scores = globalScores(base.ledger, [...participants,...Object.keys(base.ledger)])
      estimated = base.estimated
    }

    const { data: result, error: applyError } = await admin.rpc('apply_rota_restore', {
      p_vessel: vesselId, p_revision: revision,
      p_plan: {
        action, source_schedule_id: action === 'restore_version' || action === 'undo_removal' ? source : null, scores, history_estimated: estimated,
        ...(removal ? { start_date: removal.start, end_date: removal.end, removed_watches: removal.watches } : {}),
      },
    })
    if (applyError) throw applyError
    return json(req, { applied: true, action, ...(result ?? {}), ...(removal ? { removed: removal } : {}), fairness: scores })
  } catch (err) {
    const message = err instanceof Error ? err.message : (err as { message?: string })?.message ?? 'Could not change the rota'
    return json(req, { error: message }, message === 'Unauthorized' ? 401 : 400)
  }
})
