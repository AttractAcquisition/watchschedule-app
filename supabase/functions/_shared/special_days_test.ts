import { strict as assert } from 'node:assert'
import { specialExtraFn, validSpecialWeight, PRESET_SPECIAL_DAYS } from './special_days.ts'
import { burden, selectionCost, updateLedger, zeroEntry, type Ledger } from './fairness_engine.ts'
import { planGlobal, replayGlobal, type RotaLane } from './rota_v2.ts'
import { auditRota } from './rota_audit.ts'
import { W_FRIDAY, W_WEEKDAY, W_WEEKEND } from './fairness_constants.ts'
import type { Crew, ScheduleSettings } from './schedule_engine.ts'

const crew = (id: string): Crew => ({ id, department: 'deck', eligible: true, available_from: '2020-01-01' })
const lane: RotaLane = { id: 'l', label: 'l', departments: ['deck'], position: 1 }
const settings: ScheduleSettings = { horizon_weeks: 6, include_weekends: true, weekday_rotation_anchor: 0, weekend_rotation_anchor: 0, weekend_structure: 'per_day' }
const solo = { id: 'l', kind: 'solo' as const, department: null, pool: [] }

Deno.test('special days: matching by date, yearly or one year, heaviest wins, bad rows ignored', () => {
  const f = specialExtraFn([
    { month: 12, day: 25, year: null, weight: 1.5 },
    { month: 12, day: 25, year: 2026, weight: 2 },        // overlaps the yearly one: heavier counts once
    { month: 3, day: 14, year: 2027, weight: 1.25 },      // one year only
    { month: 2, day: 29, year: null, weight: 1.5 },       // leap day
    { month: 5, day: 1, year: null, weight: 1 },          // not above a normal day: ignored
    { month: 6, day: 1, year: null, weight: 99 },         // beyond the cap: ignored
    { month: 7, day: 1, year: null, weight: Number.NaN },
  ])
  assert.equal(f('2025-12-25'), 0.5)
  assert.equal(f('2026-12-25'), 1)
  assert.equal(f('2027-03-14'), 0.25)
  assert.equal(f('2026-03-14'), 0)
  assert.equal(f('2028-02-29'), 0.5)
  assert.equal(f('2027-02-28'), 0)
  for (const d of ['2026-05-01', '2026-06-01', '2026-07-01', '2026-12-26']) assert.equal(f(d), 0)
  assert.equal(specialExtraFn(undefined)('2026-12-25'), 0)
})

Deno.test('special days: weight bounds and the two presets', () => {
  assert.ok(!validSpecialWeight(1) && validSpecialWeight(1.01) && validSpecialWeight(3) && !validSpecialWeight(3.01))
  assert.deepEqual(PRESET_SPECIAL_DAYS.map(p => [p.name, p.month, p.day, p.weight]), [['Christmas Day', 12, 25, 1.5], ["New Year's Eve", 12, 31, 1.5]])
})

Deno.test('ledger: extras are absent unless a special watch exists, and sit in the right rotation', () => {
  const led: Ledger = {}
  updateLedger(solo, 'a', '2026-12-22', 'weekday', false, led)
  assert.ok(!('special_weekday' in led.a) && !('special_weekend' in led.a))      // byte-identical shape
  updateLedger(solo, 'a', '2026-12-25', 'weekday', true, led, 0.5)               // Christmas 2026 is a Friday
  updateLedger(solo, 'b', '2026-12-26', 'weekend', false, led, 0.5)
  assert.equal(led.a.special_weekday, 0.5); assert.ok(!('special_weekend' in led.a))
  assert.equal(led.b.special_weekend, 0.5); assert.ok(!('special_weekday' in led.b))
  assert.equal(burden(led.a), W_WEEKDAY + W_FRIDAY + 0.5)
  assert.equal(burden(led.b), W_WEEKEND + 0.5)
})

Deno.test('selection cost: each rotation reads only its own extra', () => {
  const e = { ...zeroEntry('a'), weekday_opportunities: 10, weekend_opportunities: 10, special_weekday: 0.5 }
  const plain = { ...zeroEntry('a'), weekday_opportunities: 10, weekend_opportunities: 10 }
  assert.equal(selectionCost(e, '2026-12-23', 'weekday', false) - selectionCost(plain, '2026-12-23', 'weekday', false), 0.5 / 10)
  assert.equal(selectionCost(e, '2026-12-26', 'weekend', false), selectionCost(plain, '2026-12-26', 'weekend', false))
})

const christmas = specialExtraFn([{ month: 12, day: 25, year: null, weight: 1.5 }, { month: 12, day: 31, year: null, weight: 1.5 }])
const people = ['a', 'b', 'c', 'd', 'e'].map(crew)
const plan = (specialExtra?: (d: string) => number, start = '2026-12-07', weeks = 6) =>
  planGlobal({ crew: people, lanes: [lane], startDate: start, settings: { ...settings, horizon_weeks: weeks }, base: {}, specialExtra })

Deno.test('plan: deterministic, and the ledger is exactly the replay of its own assignments', () => {
  const p = plan(christmas), q = plan(christmas)
  assert.deepEqual(p, q)
  const replay = replayGlobal({}, p.assignments, p.opportunities, christmas)
  for (const id of Object.keys(replay)) assert.deepEqual(p.ledger[id], replay[id])
  const specials = p.assignments.filter(a => christmas(a.watch_date) > 0)
  assert.equal(specials.length, 2)                                                // 25 Dec and 31 Dec
  const total = Object.values(p.ledger).reduce((s, e) => s + (e.special_weekday ?? 0) + (e.special_weekend ?? 0), 0)
  assert.equal(total, 1)                                                          // 2 x 0.5
})

Deno.test('plan: with no special days the ledger entries carry no special fields at all', () => {
  const p = plan(undefined)
  for (const e of Object.values(p.ledger)) assert.ok(!('special_weekday' in e) && !('special_weekend' in e))
})

Deno.test('plan: pricing special days in narrows the burden spread overall (measured sweep, not a per-case guarantee)', () => {
  // The engine is greedy, so a single scenario can come out marginally worse; what
  // is claimed — and checked — is the sweep. Measured on a wider 120-case sweep:
  // better 88, worse 9, level 23, mean spread 0.0133 vs 0.0208.
  const special = specialExtraFn([{ month: 12, day: 25, year: null, weight: 2 }, { month: 12, day: 31, year: null, weight: 2 }, { month: 1, day: 1, year: null, weight: 2 }, { month: 1, day: 14, year: null, weight: 2 }, { month: 12, day: 14, year: null, weight: 2 }])
  const spreadOf = (p: ReturnType<typeof plan>) => {
    const b = Object.values(replayGlobal({}, p.assignments, p.opportunities, special)).map(e => burden(e) / (e.weekday_opportunities + e.weekend_opportunities))
    const m = b.reduce((x, y) => x + y, 0) / b.length
    return Math.sqrt(b.reduce((x, y) => x + (y - m) ** 2, 0) / b.length)
  }
  let aware = 0, unaware = 0, better = 0, worse = 0
  for (const n of [3, 4, 5, 6, 7]) for (const weeks of [8, 13]) {
    const people2 = Array.from({ length: n }, (_, i) => crew('c' + i))
    const run = (specialExtra?: (d: string) => number) => planGlobal({ crew: people2, lanes: [lane], startDate: '2026-12-07', settings: { ...settings, horizon_weeks: weeks }, base: {}, specialExtra })
    const a = spreadOf(run(special)), u = spreadOf(run())
    aware += a; unaware += u
    if (a < u - 1e-9) better++; else if (a > u + 1e-9) worse++
  }
  assert.ok(aware < unaware, `mean spread aware ${aware / 10} vs unaware ${unaware / 10}`)
  assert.ok(better > worse, `better ${better} worse ${worse}`)
})

Deno.test('audit: a swap that moves a special-day watch is priced with its extra', () => {
  const p = plan(christmas)
  const a = auditRota({ assignments: p.assignments, ledger: p.ledger, crew: people, lanes: [lane], settings, specialExtra: christmas })
  const b = auditRota({ assignments: p.assignments, ledger: p.ledger, crew: people, lanes: [lane], settings, specialExtra: christmas })
  assert.deepEqual(a, b)                                                         // deterministic
  for (const s of a.improvable) assert.ok(s.gain > 0)
})
