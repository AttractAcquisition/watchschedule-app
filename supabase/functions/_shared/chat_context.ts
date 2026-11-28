// What the schedule assistant is told about days nobody is on watch
// (28 November 2026). Tester feedback: the assistant called a charter week a
// "gap". It was given assignments and fairness events but no charter periods,
// so a charter-paused week looked exactly like a week nobody could cover.
//
// Every day in the schedule's range with no assignment gets an explicit reason,
// decided here deterministically rather than left for the model to infer:
//   charter_pause          — inside a booked charter period (rotation paused on purpose)
//   weekend_not_rostered   — a Saturday/Sunday on a vessel that does not roster weekends
//   gap_no_eligible_crew   — generation recorded no_eligible_crew: a genuine gap
//   removed_by_captain     — the captain removed the watches in this window (Settings)
//   not_planned            — none of the above (e.g. outside every generation)
// Only gap_no_eligible_crew is a gap.

export interface ChatCharter { label: string | null; start_date: string; end_date: string }
export interface UncoveredDay { date: string; reason: 'charter_pause' | 'weekend_not_rostered' | 'gap_no_eligible_crew' | 'removed_by_captain' | 'not_planned'; charter?: string | null; resumes?: string; lanes?: string[] }

const addDay = (d: string, n = 1) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const isWeekend = (d: string) => [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())

export function uncoveredDays(input: {
  start: string
  end: string
  assignedDates: Iterable<string>
  gapDates: Iterable<{ date: string; lane: string }>
  charters: ChatCharter[]
  includeWeekends: boolean
  removedDates?: Iterable<string>
}): UncoveredDay[] {
  const assigned = new Set(input.assignedDates)
  const removed = new Set(input.removedDates ?? [])
  const gaps = new Map<string, string[]>()
  for (const g of input.gapDates) gaps.set(g.date, [...(gaps.get(g.date) ?? []), g.lane])
  const out: UncoveredDay[] = []
  for (let d = input.start; d <= input.end; d = addDay(d)) {
    // A removal owns its days outright: whatever the older plan said is gone.
    if (removed.has(d)) { out.push({ date: d, reason: 'removed_by_captain' }); continue }
    const charter = input.charters.find(c => c.start_date <= d && d <= c.end_date)
    if (charter) { out.push({ date: d, reason: 'charter_pause', charter: charter.label, resumes: addDay(charter.end_date) }); continue }
    // A day can be partly covered (one lane of two); report the lanes that were not.
    if (gaps.has(d)) { out.push({ date: d, reason: 'gap_no_eligible_crew', lanes: gaps.get(d) }); continue }
    if (assigned.has(d)) continue
    if (!input.includeWeekends && isWeekend(d)) { out.push({ date: d, reason: 'weekend_not_rostered' }); continue }
    out.push({ date: d, reason: 'not_planned' })
  }
  return out
}

/** Consecutive days with the same reason (and charter), so a charter week is one entry, not seven. */
export function groupUncovered(days: UncoveredDay[]) {
  const out: { from: string; to: string; reason: UncoveredDay['reason']; charter?: string | null; resumes?: string; lanes?: string[] }[] = []
  for (const d of days) {
    const last = out[out.length - 1]
    if (last && last.reason === d.reason && last.charter === d.charter && addDay(last.to) === d.date && d.reason !== 'gap_no_eligible_crew') last.to = d.date
    else out.push({ from: d.date, to: d.date, reason: d.reason, ...(d.charter !== undefined ? { charter: d.charter } : {}), ...(d.resumes ? { resumes: d.resumes } : {}), ...(d.lanes ? { lanes: d.lanes } : {}) })
  }
  return out
}
