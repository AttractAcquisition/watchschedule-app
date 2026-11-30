// calendar-feed — the live calendar subscription (30 Nov 2026,
// docs/print-and-export.md §4). Apple Calendar, Outlook and Google Calendar
// fetch this URL on their own schedule and show the vessel's rota.
//
//   GET /functions/v1/calendar-feed/<token>.ics
//
// Deployed with verify_jwt = false: calendar apps send no Supabase session.
// The secret token in the path is the only key, and the vessel is derived from
// it server-side — never from anything else the caller sends (the invariant
// that every function derives the vessel itself, met without a JWT). Unknown or
// reset tokens get a plain 404 that names nothing.
//
// Serves the CANONICAL rota — the same days the calendar shows: the newest
// generation that actually covers each date, the calendar-clear marker and
// "Remove watches" honoured (visibleVersions + versionOwner), charter-paused
// days left out. From 90 days back, to everything rostered ahead.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildIcs, type IcsWatch } from '../_shared/icalendar.ts'
import { readAll, visibleVersions } from '../_shared/rota_data.ts'
import { versionOwner, type ScheduleVersion } from '../_shared/rota_v2.ts'

const TOKEN = /([0-9a-f]{64})(?:\.ics)?\/?$/
const LOOKBACK_DAYS = 90
const text = (body: string, status: number) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('Method not allowed', 405)
  const url = new URL(req.url)
  const token = url.pathname.match(TOKEN)?.[1] ?? url.searchParams.get('token') ?? ''
  if (!/^[0-9a-f]{64}$/.test(token)) return text('Not found', 404)
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data: feed, error: fe } = await admin.from('calendar_feeds').select('vessel_id,crew_id').eq('token', token).maybeSingle()
    if (fe) throw fe
    if (!feed) return text('Not found', 404)
    const vesselId = feed.vessel_id as string
    const crewId = (feed.crew_id as string | null) ?? null

    const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10)
    const [{ data: vessel, error: ve }, { data: versionRows, error: se }, { data: laneRows, error: le }, { data: crewRows, error: ce }, { data: charterRows, error: che }, assignmentRows] = await Promise.all([
      admin.from('vessels').select('name').eq('id', vesselId).single(),
      admin.from('schedules').select('id,start_date,end_date,generated_at').eq('vessel_id', vesselId),
      admin.from('watch_lanes').select('id,label,active').eq('vessel_id', vesselId),
      admin.from('crew_members').select('id,full_name').eq('vessel_id', vesselId),
      admin.from('charter_periods').select('start_date,end_date,label').eq('vessel_id', vesselId).eq('status', 'booked'),
      readAll(admin, 'watch_assignments', vesselId),
    ])
    for (const e of [ve, se, le, ce, che]) if (e) throw e

    const owner = versionOwner(await visibleVersions(admin, vesselId, (versionRows ?? []) as ScheduleVersion[]))
    const lanes = (laneRows ?? []) as { id: string; label: string; active: boolean }[]
    const laneLabel = new Map<string, string>(lanes.map((l) => [l.id, l.label]))
    const name = new Map<string, string>(((crewRows ?? []) as { id: string; full_name: string }[]).map((c) => [c.id, c.full_name]))
    const charters = (charterRows ?? []) as { start_date: string; end_date: string; label: string | null }[]
    const paused = (d: string) => charters.some((c) => c.start_date <= d && d <= c.end_date)

    const watches: IcsWatch[] = (assignmentRows as { schedule_id: string; lane_id: string; crew_id: string; watch_date: string }[])
      .filter((a) => a.watch_date >= since && owner(a.watch_date) === a.schedule_id && !paused(a.watch_date))
      .filter((a) => !crewId || a.crew_id === crewId)
      .map((a) => ({ date: a.watch_date, laneId: a.lane_id, laneLabel: laneLabel.get(a.lane_id) ?? 'Watch', crewId: a.crew_id, crewName: name.get(a.crew_id) ?? 'Crew' }))

    const vesselName = (vessel?.name as string | null) || 'Vessel'
    const person = crewId ? name.get(crewId) ?? 'Crew' : null
    const ics = buildIcs({
      vesselName,
      scope: crewId ? `crew-${crewId}` : 'vessel',
      calendarName: person ? `${person} — watches (${vesselName})` : `${vesselName} — watch schedule`,
      watches,
      pauses: charters.filter((c) => c.end_date >= since).map((c) => ({ start: c.start_date, end: c.end_date, label: c.label })),
      personal: !!crewId,
      multiLane: lanes.filter((l) => l.active).length > 1,
    })

    // Best effort: lets the owner see a link is in use. Never fails the feed.
    admin.from('calendar_feeds').update({ last_fetched_at: new Date().toISOString() }).eq('token', token).then(() => {}, () => {})

    return new Response(req.method === 'HEAD' ? null : ics, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="watch-schedule.ics"',
        'Cache-Control': 'private, max-age=900',
      },
    })
  } catch (err) {
    console.error('calendar-feed', err instanceof Error ? err.message : err)
    return text('The calendar could not be loaded. Try again later.', 500)
  }
})
