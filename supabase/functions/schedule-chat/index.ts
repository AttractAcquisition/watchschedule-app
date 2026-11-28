// schedule-chat (backend.md §6.7) — Claude Q&A grounded STRICTLY in the vessel's
// own current schedule + fairness data. JWT-auth; vessel_id RE-DERIVED from the
// JWT; loads ONLY this vessel's rows (server-side tenant scoping) — it never
// accepts schedule data from the client and never reads another vessel's data.
// The Anthropic key never leaves the function.
import { versionOwner, type ScheduleVersion } from '../_shared/rota_v2.ts'
import { visibleVersions } from '../_shared/rota_data.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { handlePreflight, json } from '../_shared/cors.ts'
import { claudeChat, type ChatTurn } from '../_shared/anthropic.ts'
import { groupUncovered, uncoveredDays } from '../_shared/chat_context.ts'

const initials = (full: string) => {
  const t = full.trim().split(/\s+/).filter(Boolean)
  if (t.length === 0) return '—'
  if (t.length === 1) return t[0].slice(0, 2).toUpperCase()
  return (t[0][0] + t[t.length - 1][0]).toUpperCase()
}
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dow = (d: string) => WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]

const SYSTEM_BASE = `You are WatchSchedule's assistant — a tool for superyacht captains.
Answer ONLY from the VESSEL DATA provided below. Rules:
- Be concise and factual. Cite specific dates, crew initials, scores and counts.
- Wrap every cited datum (a date, crew initials, a score, a count) in backticks.
- When asked WHY someone is on a watch, use the recorded fairness EVENT for that
  date/crew (its reason_code + detail) — explain the actual recorded reason; never invent one.
- If the question cannot be answered from this data (e.g. weather, other vessels,
  anything not present), say plainly that it is not in this schedule's data. Do NOT fabricate.
- Fairness is vessel-wide, never per lane or department. Departments may overlap across lanes, but a person can only work once per date.
- Explain unequal restricted pools honestly: the engine cannot make a two-person dedicated pool work as rarely as a five-person dedicated pool when both must fill one daily watch.
- Fairness includes projected watches. If history_estimated is true, older availability is estimated.
- You only ever have THIS vessel's data; you cannot access any other vessel.
- Days with nobody on watch are listed in days_without_watch, each with its reason. Use that reason; never infer one:
  - charter_pause: a planned charter — the rotation is paused on purpose and resumes on the "resumes" date. It is NOT a gap; never call it one.
  - weekend_not_rostered: the vessel does not roster weekends. Not a gap.
  - gap_no_eligible_crew: a genuine gap — nobody eligible could stand it. Only these are gaps.
  - removed_by_captain: the captain removed the watches for this window in Settings. Nobody is on watch by choice; it is NOT a gap.
  - not_planned: no generation covers the day yet.
- Crew on booked leave are listed in crew_leave; their leave days neither count for nor against their fairness.
- Markdown tables are fine for lists of dates or crew; keep them short.`

Deno.serve(async (req) => {
  const pre = handlePreflight(req)
  if (pre) return pre
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } })
    const { data: userData, error: userErr } = await userClient.auth.getUser()
    if (userErr || !userData.user) return json(req, { error: 'unauthorized' }, 401)
    const userId = userData.user.id

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data: vessel } = await admin.from('vessels').select('id,name').eq('owner_id', userId).maybeSingle()
    if (!vessel) return json(req, { error: 'vessel not found for user' }, 400)
    const vesselId = vessel.id as string

    const { message, history } = (await req.json()) as { message?: string; history?: ChatTurn[] }
    if (!message || typeof message !== 'string') return json(req, { error: 'message required' }, 400)

    // --- load ONLY this vessel's data (server-side tenant scoping) ---
    const [{ data: crewRows }, { data: laneRows }, { data: sched }, { data: charterRows }, { data: leaveRows }, { data: settingsRow }] = await Promise.all([
      admin.from('crew_members').select('id,full_name,position,department').eq('vessel_id', vesselId),
      admin.from('watch_lanes').select('id,label,department,active').eq('vessel_id', vesselId),
      admin.from('schedules').select('id,start_date,end_date,engine_version,rota_snapshot,generated_at').eq('vessel_id', vesselId).eq('is_current', true).maybeSingle(),
      admin.from('charter_periods').select('label,start_date,end_date').eq('vessel_id', vesselId).eq('status', 'booked').order('start_date'),
      admin.from('crew_leave').select('crew_member_id,start_date,end_date,label').eq('vessel_id', vesselId).eq('status', 'booked').order('start_date'),
      admin.from('watch_settings').select('include_weekends,weekend_structure').eq('vessel_id', vesselId).maybeSingle(),
    ])
    const crewById = new Map((crewRows ?? []).map((c) => [c.id, c]))
    const snapshot = sched?.rota_snapshot as { lanes?: { id: string; label: string; departments: string[] }[] } | null
    const { data: memberships } = await admin.from('lane_departments').select('lane_id,department').eq('vessel_id', vesselId)
    const contextLanes = snapshot?.lanes ?? (laneRows ?? []).filter(l => l.active).map(l => ({ ...l, departments: (memberships ?? []).filter(m => m.lane_id === l.id).map(m => m.department) }))
    const laneById = new Map(contextLanes.map(l => [l.id, l]))
    const crewLabel = (id: string | null) => { const c = id ? crewById.get(id) : null; return c ? `${initials(c.full_name)} (${c.full_name})` : '—' }
    const laneLabel = (id: string) => laneById.get(id)?.label ?? '—'

    let assignments: unknown[] = []
    let events: unknown[] = []
    let daysWithoutWatch: unknown[] = []
    const charters = (charterRows ?? []).map(c => ({ label: c.label as string | null, start_date: c.start_date as string, end_date: c.end_date as string }))
    if (sched) {
      const [{ data: asgAll }, { data: evAll }, { data: versionRows }] = await Promise.all([
        admin.from('watch_assignments').select('lane_id,crew_id,watch_date,day_type,is_friday').eq('schedule_id', sched.id).order('watch_date'),
        admin.from('fairness_events').select('lane_id,crew_id,watch_date,reason_code,detail').eq('schedule_id', sched.id).order('watch_date'),
        admin.from('schedules').select('id,start_date,end_date,generated_at,rota_snapshot').eq('vessel_id', vesselId),
      ])
      // Days a newer "Remove watches" version owns are no longer this
      // schedule's: hide its watches there and say why the days are empty.
      const versions = await visibleVersions(admin, vesselId, (versionRows ?? []) as (ScheduleVersion & { rota_snapshot: { removed?: boolean } | null })[])
      const owner = versionOwner(versions)
      const removalIds = new Set(versions.filter(v => v.rota_snapshot?.removed).map(v => v.id))
      const removedDates: string[] = []
      for (let d = sched.start_date as string; d <= (sched.end_date as string); d = new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)) {
        const o = owner(d)
        if (o && removalIds.has(o)) removedDates.push(d)
      }
      const removedSet = new Set(removedDates)
      const asg = ((asgAll ?? []) as { lane_id: string; crew_id: string; watch_date: string; day_type: string; is_friday: boolean }[]).filter(a => !removedSet.has(a.watch_date))
      const ev = ((evAll ?? []) as { lane_id: string; crew_id: string | null; watch_date: string | null; reason_code: string; detail: unknown }[]).filter(e => !e.watch_date || !removedSet.has(e.watch_date))
      assignments = (asg ?? []).map((a) => ({ date: a.watch_date, day: dow(a.watch_date), lane: laneLabel(a.lane_id), crew: crewLabel(a.crew_id), is_friday: a.is_friday, day_type: a.day_type }))
      events = (ev ?? []).map((e) => {
        const d = (e.detail ?? {}) as { candidates?: { crew_id: string; cost: number }[]; excluded?: { crew_id: string; reason: string }[] }
        return {
          date: e.watch_date, day: e.watch_date ? dow(e.watch_date) : null, lane: laneLabel(e.lane_id), crew: crewLabel(e.crew_id), reason_code: e.reason_code, detail: e.detail,
          candidates: (d.candidates ?? []).map((c) => ({ crew: crewLabel(c.crew_id), cost: c.cost })),
          excluded: (d.excluded ?? []).map((x) => ({ crew: crewLabel(x.crew_id), reason: x.reason })),
        }
      })
      daysWithoutWatch = groupUncovered(uncoveredDays({
        start: sched.start_date, end: sched.end_date,
        assignedDates: (asg ?? []).map((a) => a.watch_date as string),
        gapDates: (ev ?? []).filter((e) => e.reason_code === 'no_eligible_crew' && e.watch_date).map((e) => ({ date: e.watch_date as string, lane: laneLabel(e.lane_id) })),
        charters,
        includeWeekends: settingsRow?.include_weekends !== false,
        removedDates,
      }))
    }
    const { data: ledger } = await admin.from('vessel_fairness').select('crew_id,total_watches,weekday_watches,weekend_watches,friday_watches,weekday_opportunities,weekend_opportunities,friday_opportunities,last_watch_date,consecutive_run,fairness_score,balance,history_estimated').eq('vessel_id', vesselId)
    // C2 — include opportunity denominators so the assistant explains fairness from
    // honest RATES ("stood X of Y available weekends"), not absolute counts.
    const ledgerCtx = (ledger ?? []).map((l) => ({ scope: 'vessel', balance: l.balance, history_estimated: l.history_estimated, crew: crewLabel(l.crew_id), total_watches: l.total_watches, weekday_watches: l.weekday_watches, weekend_watches: l.weekend_watches, friday_watches: l.friday_watches, weekday_opportunities: l.weekday_opportunities, weekend_opportunities: l.weekend_opportunities, friday_opportunities: l.friday_opportunities, last_watch_date: l.last_watch_date, consecutive_run: l.consecutive_run, fairness_score: l.fairness_score }))

    const context = {
      vessel_name: vessel.name,
      schedule: sched ? { start_date: sched.start_date, end_date: sched.end_date } : null,
      lanes: contextLanes,
      crew: (crewRows ?? []).map((c) => ({ initials: initials(c.full_name), full_name: c.full_name, position: c.position, department: c.department })),
      settings: settingsRow ? { include_weekends: settingsRow.include_weekends, weekend_structure: settingsRow.weekend_structure } : null,
      charters: charters.map(c => ({ label: c.label, from: c.start_date, to: c.end_date })),
      crew_leave: (leaveRows ?? []).map((l) => ({ crew: crewLabel(l.crew_member_id), from: l.start_date, to: l.end_date, label: l.label })),
      days_without_watch: daysWithoutWatch,
      assignments, fairness_ledger: ledgerCtx, fairness_events: events,
    }
    const system = `${SYSTEM_BASE}\n\n=== VESSEL DATA (JSON) ===\n${JSON.stringify(context)}`

    // history (sanitised) + current message
    const turns: ChatTurn[] = []
    for (const h of Array.isArray(history) ? history : []) {
      if ((h?.role === 'user' || h?.role === 'assistant') && typeof h.content === 'string') turns.push({ role: h.role, content: h.content })
    }
    turns.push({ role: 'user', content: message })

    const reply = await claudeChat({ system, messages: turns, maxTokens: 1024 })

    // optional persistence (so a conversation survives reloads)
    await admin.from('chat_messages').insert([
      { vessel_id: vesselId, role: 'user', content: message },
      { vessel_id: vesselId, role: 'assistant', content: reply },
    ])

    return json(req, { reply })
  } catch (err) {
    return json(req, { error: err instanceof Error ? err.message : 'unknown error' }, 500)
  }
})
