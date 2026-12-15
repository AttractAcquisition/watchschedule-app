import type { Assignment, DashboardData } from './useDashboardData'

export function watchConflict(data: DashboardData, a: Assignment) {
  const c = data.crewById.get(a.crew_id)
  if ((c?.signed_off_on && a.watch_date > c.signed_off_on) ||
      c?.service_breaks?.some(b => a.watch_date >= b.start && a.watch_date <= b.end)) return 'Signed off'
  if (data.leave.some(l => l.crew_member_id === a.crew_id && l.start_date <= a.watch_date && l.end_date >= a.watch_date)) return 'On leave'
}
