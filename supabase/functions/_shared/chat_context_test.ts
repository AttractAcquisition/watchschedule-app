import { strict as assert } from 'node:assert'
import { groupUncovered, uncoveredDays } from './chat_context.ts'

const dates = (from: string, to: string) => {
  const out: string[] = []
  for (let d = from; d <= to; d = new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)) out.push(d)
  return out
}

Deno.test('a charter week is a charter pause — one entry with its resume date — never a gap', () => {
  const assigned = dates('2026-12-01', '2026-12-31').filter(d => d < '2026-12-07' || d > '2026-12-13')
  const days = uncoveredDays({ start: '2026-12-01', end: '2026-12-31', assignedDates: assigned, gapDates: [], charters: [{ label: 'Owner trip', start_date: '2026-12-07', end_date: '2026-12-13' }], includeWeekends: true })
  assert.equal(days.length, 7)
  assert.ok(days.every(d => d.reason === 'charter_pause'))
  assert.deepEqual(groupUncovered(days), [{ from: '2026-12-07', to: '2026-12-13', reason: 'charter_pause', charter: 'Owner trip', resumes: '2026-12-14' }])
})

Deno.test('only a recorded no_eligible_crew day is a gap; weekends off are named as such', () => {
  const weekdays = dates('2026-12-01', '2026-12-14').filter(d => ![0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()) && d !== '2026-12-09')
  const days = uncoveredDays({ start: '2026-12-01', end: '2026-12-14', assignedDates: weekdays, gapDates: [{ date: '2026-12-09', lane: 'Deck' }], charters: [], includeWeekends: false })
  const g = groupUncovered(days)
  assert.deepEqual(g.filter(x => x.reason === 'gap_no_eligible_crew'), [{ from: '2026-12-09', to: '2026-12-09', reason: 'gap_no_eligible_crew', lanes: ['Deck'] }])
  assert.deepEqual(g.filter(x => x.reason === 'weekend_not_rostered').map(x => x.from), ['2026-12-05', '2026-12-12'])
  assert.equal(g.filter(x => x.reason === 'not_planned').length, 0)
})

Deno.test('a charter wins over a gap event on the same day, and a covered day is never listed', () => {
  const days = uncoveredDays({ start: '2026-12-01', end: '2026-12-03', assignedDates: ['2026-12-01'], gapDates: [{ date: '2026-12-02', lane: 'L' }], charters: [{ label: null, start_date: '2026-12-02', end_date: '2026-12-02' }], includeWeekends: true })
  assert.deepEqual(days.map(d => [d.date, d.reason]), [['2026-12-02', 'charter_pause'], ['2026-12-03', 'not_planned']])
})

Deno.test('days the captain removed are named as removed, never as a gap or unplanned', () => {
  const days = uncoveredDays({ start: '2027-01-01', end: '2027-01-04', assignedDates: ['2027-01-01'], gapDates: [{ date: '2027-01-03', lane: 'L' }], charters: [], includeWeekends: true, removedDates: ['2027-01-02', '2027-01-03', '2027-01-04'] })
  assert.deepEqual(groupUncovered(days), [{ from: '2027-01-02', to: '2027-01-04', reason: 'removed_by_captain' }])
})
