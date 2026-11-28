// The window a "Remove watches" request may cover (28 November 2026,
// docs/calendar-restore.md §Remove a window).
//
// The same caps as a generation window: a begun window starts today, because
// a watch already stood is history and is not removed here (Clear all watches,
// or a past-watch record, is the tool for that); at most 91 days inclusive.
// The RPC re-checks both.

const DAY = 86_400_000
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY)

export function removalWindow(start: string, end: string, today: string): { start: string; end: string } | { error: string } {
  if (end < start) return { error: 'The window ends before it starts.' }
  if (end < today) return { error: 'That window has already passed. Watches already stood are not removed here.' }
  const from = start < today ? today : start
  if (days(from, end) > 90) return { error: 'A window covers at most 91 days (~3 months).' }
  return { start: from, end }
}
