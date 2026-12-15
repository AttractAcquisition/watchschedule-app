// The rota arranged for reading (30 Nov 2026, docs/print-and-export.md).
//
// Pure arrangement over what the dashboard already holds — the canonical
// assignments resolved in useDashboardData. It computes no rota: every name
// here was written by a server function. Shared by the on-screen "View as"
// views and by the printed formats, so the screen and the paper cannot disagree
// about a day.
import { addDays, format, parseISO } from 'date-fns'
import type { DashboardData } from './useDashboardData'

export type RotaView = 'month' | 'week' | 'list' | 'crew'

export const ROTA_VIEWS: { value: RotaView; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'list', label: 'List' },
  { value: 'crew', label: 'By crew' },
]

const VIEW_KEY = 'ws.rotaView'

/** The view this browser last used. Browser storage can be unavailable; that is never an error. */
export function savedView(): RotaView {
  try {
    const v = window.localStorage.getItem(VIEW_KEY)
    return ROTA_VIEWS.some((x) => x.value === v) ? (v as RotaView) : 'month'
  } catch { return 'month' }
}
export function saveView(view: RotaView) {
  try { window.localStorage.setItem(VIEW_KEY, view) } catch { /* private mode: keep it for this visit only */ }
}

/** First name for the narrowest cells; the full name is one tap away. */
export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] || '—'
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = format(addDays(parseISO(d), 1), 'yyyy-MM-dd')) out.push(d)
  return out
}

export interface ListRow {
  date: string
  charter: { label: string | null; resumes: string } | null
  /** One entry per lane, in lane order: the full name, or null for a gap. */
  lanes: { laneId: string; label: string; name: string | null; manual: boolean }[]
  /** Whether a generation rostered the day (a null name is then a real gap). */
  scheduled: boolean
}

/** Every day in the span that is rostered, has a watch, or is a charter pause. */
export function listRows(data: DashboardData, start: string, end: string): ListRow[] {
  const scheduled = new Set(data.scheduledDates.length ? data.scheduledDates : data.assignments.map((a) => a.watch_date))
  const byKey = new Map(data.assignments.map((a) => [`${a.lane_id}:${a.watch_date}`, a]))
  const rows: ListRow[] = []
  for (const date of datesBetween(start, end)) {
    const c = data.charters.find((x) => x.start_date <= date && date <= x.end_date)
    const lanes = data.lanes.map((l) => {
      const a = byKey.get(`${l.id}:${date}`)
      return { laneId: l.id, label: l.label, name: a ? data.crewById.get(a.crew_id)?.full_name ?? '—' : null, manual: !!a?.is_manual }
    })
    if (!c && !scheduled.has(date) && lanes.every((l) => !l.name)) continue
    rows.push({
      date,
      charter: c ? { label: c.label, resumes: format(addDays(parseISO(c.end_date), 1), 'yyyy-MM-dd') } : null,
      lanes: c ? lanes.map((l) => ({ ...l, name: null })) : lanes,
      scheduled: scheduled.has(date),
    })
  }
  return rows
}

export interface CrewRow {
  crewId: string
  name: string
  position: string
  watches: { date: string; lane: string }[]
  /** Leave touching the span, as stored. */
  leave: { start: string; end: string }[]
}

/** Each watch-keeping crew member with their own watches in the span. */
export function crewRows(data: DashboardData, start: string, end: string): CrewRow[] {
  const paused = (d: string) => data.charters.some((c) => c.start_date <= d && d <= c.end_date)
  const laneLabel = new Map(data.lanes.map((l) => [l.id, l.label]))
  const mine = new Map<string, { date: string; lane: string }[]>()
  for (const a of data.assignments) {
    if (a.watch_date < start || a.watch_date > end || paused(a.watch_date)) continue
    mine.set(a.crew_id, [...(mine.get(a.crew_id) ?? []), { date: a.watch_date, lane: laneLabel.get(a.lane_id) ?? '' }])
  }
  // Everyone who can stand a watch, plus anyone holding one in the span (a
  // crew member since made ineligible still stood what they stood).
  const ids = new Set([...data.crew.filter((c) => c.eligible && (!c.signed_off_on || c.signed_off_on >= start)).map((c) => c.id), ...mine.keys()])
  return [...ids]
    .map((id) => {
      const c = data.crewById.get(id)
      return {
        crewId: id,
        name: c?.full_name ?? '—',
        position: c?.position ?? '',
        watches: (mine.get(id) ?? []).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.lane.localeCompare(y.lane))),
        leave: data.leave.filter((l) => l.crew_member_id === id && l.start_date <= end && l.end_date >= start).map((l) => ({ start: l.start_date, end: l.end_date })),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
