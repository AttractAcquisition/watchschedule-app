import { strict as assert } from 'node:assert'
import { manualDay, manualOverlaps, replacementToken } from './forward_watch.ts'
import { canonicalHistory, globalScores, planGlobal, replayGlobal } from './rota_v2.ts'

const lanes = [{ id: 'deck', label: 'Deck', position: 1, departments: ['deck'] }]
const crew = ['a', 'b', 'c', 'd'].map(id => ({ id, department: 'deck', eligible: true, available_from: '2026-01-01' }))
const dates = ['2027-01-01', '2027-01-02', '2027-01-03']
const days = dates.map((watch_date, i) => manualDay(watch_date, [{ watch_date, lane_id: 'deck', crew_id: crew[i].id }], lanes, crew, []))
const versions = days.map(d => ({ id: d.start_date, start_date: d.start_date, end_date: d.end_date, generated_at: '2026-12-13' }))
const rows = days.flatMap(d => d.assignments.map(a => ({ ...a, schedule_id: d.start_date, is_manual: true })))
const opportunities = days.flatMap(d => d.snapshot.opportunities.map(o => ({ ...o, schedule_id: d.start_date })))

Deno.test('Jan 1–3 immediately change projected Friday, weekend and fairness totals', () => {
  const ledger = replayGlobal({}, rows, opportunities)
  assert.equal(ledger.a.friday_watches, 1)
  assert.equal(ledger.b.weekend_watches, 1)
  assert.equal(ledger.c.weekend_watches, 1)
  assert.equal(ledger.d.weekend_opportunities, 2)
  assert.equal(ledger.d.total_watches, 0)
  assert.ok(globalScores(ledger, crew.map(c => c.id)).some(s => s.fairness_score !== null))
})

Deno.test('overlap consent excludes superseded rows, binds the range and is invalidated by edits', async () => {
  const overlaps = manualOverlaps(versions, rows, dates[0], dates[1])
  assert.deepEqual(overlaps.map(o => o.watch_date), dates.slice(0, 2))
  const token = await replacementToken('boat', 1, dates[0], dates[1], overlaps)
  assert.notEqual(token, await replacementToken('boat', 2, dates[0], dates[1], overlaps))
  assert.notEqual(token, await replacementToken('boat', 1, dates[0], dates[2], overlaps))
  assert.notEqual(token, await replacementToken('boat', 1, dates[0], dates[1], overlaps.slice(1)))
  const next = { id: 'next', start_date: dates[0], end_date: dates[1], generated_at: '2026-12-14' }
  assert.deepEqual(manualOverlaps([...versions, next], rows, dates[0], dates[2]).map(o => o.watch_date), [dates[2]])
})

Deno.test('narrow generation replaces Jan 1–2, retains Jan 3 and agrees with a fresh replay', () => {
  const past = canonicalHistory(versions, rows, opportunities, dates[0], dates[1])
  const plan = planGlobal({ startDate: dates[0], endDate: dates[1], crew, lanes, base: {},
    settings: { include_weekends: true, horizon_weeks: 1, weekday_rotation_anchor: 0, weekend_rotation_anchor: 0 },
    retained: { assignments: past.retainedAssignments, opportunities: past.retainedOpportunities } })
  const expected = replayGlobal({}, [...plan.assignments, rows[2]], [...plan.opportunities, ...opportunities.filter(o => o.watch_date === dates[2])])
  assert.deepEqual(plan.scores, globalScores(expected, crew.map(c => c.id)))
  assert.equal(plan.scores.reduce((n, s) => n + s.total_watches, 0), 3)
})

Deno.test('single-day availability, sibling lanes and clearing the final watch', () => {
  const d = dates[0]
  const both = [...lanes, { id: 'eng', label: 'Engine', position: 2, departments: ['engineering'] }]
  const people = [...crew, { ...crew[0], id: 'e', department: 'engineering' }]
  const leave = [{ crew_id: 'c', start: d, end: d }]
  const first = manualDay(d, [rows[0]], both, people, leave)
  assert.deepEqual(first.snapshot.opportunities.map(o => o.crew_id), ['a', 'b', 'd'])
  const engine = { lane_id: 'eng', crew_id: 'e', watch_date: d }
  assert.equal(manualDay(d, [rows[0], engine], both, people, leave).assignments.length, 2)
  assert.throws(() => manualDay(d, [rows[0], { ...engine, crew_id: 'a' }], both, people, leave))
  assert.deepEqual(manualDay(d, [], both, people, leave).snapshot.opportunities, [])
})
