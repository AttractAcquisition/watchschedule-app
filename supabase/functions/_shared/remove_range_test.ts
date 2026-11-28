import { strict as assert } from 'node:assert'
import { removalWindow } from './remove_range.ts'
import { canonicalHistory, type HistoricalAssignment } from './rota_v2.ts'

const asg = (schedule_id: string, watch_date: string): HistoricalAssignment => ({ schedule_id, watch_date, crew_id: 'c1', lane_id: 'l1', day_type: 'weekday', is_friday: false } as HistoricalAssignment)

Deno.test('a removal window has the generation caps: begun windows start today, at most 91 days', () => {
  assert.deepEqual(removalWindow('2027-01-01', '2027-01-31', '2026-11-28'), { start: '2027-01-01', end: '2027-01-31' })
  assert.deepEqual(removalWindow('2026-11-01', '2026-11-30', '2026-11-28'), { start: '2026-11-28', end: '2026-11-30' })
  assert.ok('error' in removalWindow('2026-10-01', '2026-10-31', '2026-11-28'))
  assert.ok('error' in removalWindow('2027-01-31', '2027-01-01', '2026-11-28'))
  assert.deepEqual(removalWindow('2027-01-01', '2027-04-01', '2026-11-28'), { start: '2027-01-01', end: '2027-04-01' })
  assert.ok('error' in removalWindow('2027-01-01', '2027-04-02', '2026-11-28'))
})

Deno.test('an empty removal version owns exactly its window: January goes, December and February stay', () => {
  const versions = [
    { id: 'gen', start_date: '2026-12-01', end_date: '2027-02-28', generated_at: '2026-11-20T10:00:00Z' },
    { id: 'removal', start_date: '2027-01-01', end_date: '2027-01-31', generated_at: '2026-11-28T10:00:00Z' },
  ]
  const rows = ['2026-12-15', '2027-01-01', '2027-01-15', '2027-01-31', '2027-02-01'].map(d => asg('gen', d))
  const kept = canonicalHistory(versions, rows, [], '2099-12-31').assignments.map(a => a.watch_date)
  assert.deepEqual(kept, ['2026-12-15', '2027-02-01'])
})

Deno.test('a generation over the removed window afterwards wins it back; undo (dropping the removal) restores the old plan', () => {
  const gen = { id: 'gen', start_date: '2027-01-01', end_date: '2027-01-31', generated_at: '2026-11-20T10:00:00Z' }
  const removal = { id: 'removal', start_date: '2027-01-01', end_date: '2027-01-31', generated_at: '2026-11-28T10:00:00Z' }
  const regen = { id: 'regen', start_date: '2027-01-01', end_date: '2027-01-15', generated_at: '2026-11-28T11:00:00Z' }
  const rows = [asg('gen', '2027-01-10'), asg('gen', '2027-01-20'), asg('regen', '2027-01-10')]
  const after = canonicalHistory([gen, removal, regen], rows, [], '2099-12-31').assignments.map(a => `${a.schedule_id}:${a.watch_date}`)
  assert.deepEqual(after, ['regen:2027-01-10'])
  const undone = canonicalHistory([gen, regen], rows, [], '2099-12-31').assignments.map(a => `${a.schedule_id}:${a.watch_date}`)
  assert.deepEqual(undone.sort(), ['gen:2027-01-20', 'regen:2027-01-10'])
})
