import { strict as assert } from 'node:assert'
import { draftConfig } from './horizon_draft.ts'
import { validateLanes } from './rota_v2.ts'
import { recommendHorizon } from './horizon_recommender.ts'

Deno.test('a draft from an unsaved onboarding form yields a recommendation', () => {
  const { settings, lanes } = draftConfig({ schedule_start_date: '2026-12-01', include_weekends: true, weekend_structure: 'sat_sun_block', lanes: [{ departments: ['deck', 'officer'] }] })
  validateLanes(lanes, 'solo')
  const crew = ['a', 'b', 'c', 'd'].map(id => ({ id, department: 'deck', eligible: true, available_from: '2020-01-01' }))
  const r = recommendHorizon({ startDate: settings.schedule_start_date, settings, lanes, crew, base: {} })
  assert.ok(r.suggested_weeks >= 1 && r.suggested_weeks <= 13)
  assert.equal(settings.weekend_structure, 'sat_sun_block')
})

Deno.test('a draft is validated, never trusted', () => {
  assert.throws(() => draftConfig({}), /at least one watch lane/)
  assert.throws(() => draftConfig({ lanes: [{ departments: ['bogus'] }] }), /at least one department/)
  const { settings, lanes } = draftConfig({ lanes: [{ departments: ['deck', 'bogus'] }], weekend_structure: 'nonsense' as never, schedule_start_date: 'not-a-date' })
  assert.deepEqual(lanes[0].departments, ['deck'])
  assert.equal(settings.weekend_structure, 'per_day')
  assert.match(settings.schedule_start_date, /^\d{4}-\d{2}-\d{2}$/)
  // More lanes than the plan allows is refused by the same check a saved configuration gets.
  assert.throws(() => validateLanes(draftConfig({ lanes: [{ departments: ['deck'] }, { departments: ['interior'] }] }).lanes, 'solo'))
})
