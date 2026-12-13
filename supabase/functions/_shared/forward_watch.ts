import { isoWeekday } from './fairness_engine.ts'
import { makeAvailability, type Crew, type LeaveRange, type PlannedAssignment } from './schedule_engine.ts'
import { versionOwner, type RotaLane, type ScheduleVersion } from './rota_v2.ts'

type Cell = Pick<PlannedAssignment, 'lane_id' | 'crew_id' | 'watch_date'>

// A one-day version can't claim intervening dates. Carry other lanes forward
// on the same date, and count opportunities only for lanes actually staffed.
export function manualDay(date: string, cells: Cell[], lanes: RotaLane[], crew: Crew[], leave: LeaveRange[]) {
  const occupied = new Set(cells.map(c => c.lane_id))
  const assigned = new Set(cells.map(c => c.crew_id))
  if (occupied.size !== cells.length || assigned.size !== cells.length ||
      cells.some(c => c.watch_date !== date || !lanes.some(l => l.id === c.lane_id) || !crew.some(p => p.id === c.crew_id))) {
    throw new Error('Invalid or duplicate watch on this date.')
  }
  const available = makeAvailability(crew, leave)
  const departments = new Set(lanes.filter(l => occupied.has(l.id)).flatMap(l => l.departments))
  const opportunities = crew.filter(c => assigned.has(c.id) ||
    (c.eligible && c.department && departments.has(c.department) && available(c.id, date)))
    .map(c => ({ crew_id: c.id, watch_date: date }))
  const assignments: PlannedAssignment[] = cells.map(({ lane_id, crew_id }) => ({
    lane_id, crew_id, watch_date: date, day_type: isoWeekday(date) >= 6 ? 'weekend' : 'weekday',
    is_friday: isoWeekday(date) === 5,
  }))
  return {
    start_date: date, end_date: date, horizon_weeks: 1, assignments,
    snapshot: { manual_forward: true, lanes, opportunities, scheduled_dates: cells.length ? [date] : [], weekend_structure: 'per_day' },
  }
}

export function manualOverlaps(versions: ScheduleVersion[], rows: (Cell & { schedule_id: string; is_manual?: boolean })[], start: string, end: string) {
  const owner = versionOwner(versions)
  return rows.filter(a => a.is_manual && a.watch_date >= start && a.watch_date <= end && owner(a.watch_date) === a.schedule_id)
    .map(({ watch_date, lane_id, crew_id, schedule_id }) => ({ watch_date, lane_id, crew_id, schedule_id }))
    .sort((a, b) => a.watch_date.localeCompare(b.watch_date) || a.lane_id.localeCompare(b.lane_id))
}

// Never accept a generic "yes" for a different window, revision or set of people.
export async function replacementToken(vessel: string, revision: number, start: string, end: string, rows: ReturnType<typeof manualOverlaps>) {
  const bytes = new TextEncoder().encode(JSON.stringify([vessel, revision, start, end, rows]))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}
