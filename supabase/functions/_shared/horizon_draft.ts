import { DEPARTMENTS, type RotaLane } from './rota_v2.ts'
import type { ScheduleSettings } from './schedule_engine.ts'

// The settings form may send its CURRENT, possibly unsaved, values (28 Nov 2026).
// During onboarding "Suggest fairest horizon" sits in the form before anything
// has been saved, so reading only the stored configuration failed with "Configure
// your watch lanes" on every first-time vessel — and even after saving, the
// suggestion described the saved settings rather than the ones on screen. A draft
// is validated exactly as a saved configuration would be, and never written.
export interface HorizonDraft {
  schedule_start_date?: string
  min_rest_days?: number
  weekly_watch_cap?: number
  include_weekends?: boolean
  weekend_structure?: ScheduleSettings['weekend_structure']
  weekday_rotation_anchor?: number
  weekend_rotation_anchor?: number
  lanes?: { departments?: string[] }[]
}
const STRUCTURES = ['per_day', 'sat_sun_block', 'fri_sat_sun_block']

export function draftConfig(draft: HorizonDraft): { settings: ScheduleSettings & { schedule_start_date: string }; lanes: RotaLane[] } {
  if (!Array.isArray(draft.lanes) || !draft.lanes.length) throw new Error('Choose at least one watch lane first.')
  const lanes = draft.lanes.map((l, i) => ({
    id: `draft-${i + 1}`, label: `Lane ${i + 1}`, position: i + 1,
    departments: (Array.isArray(l?.departments) ? l.departments : []).filter(d => (DEPARTMENTS as readonly string[]).includes(d)),
  }))
  if (lanes.some(l => !l.departments.length)) throw new Error('Give every watch lane at least one department first.')
  const start = typeof draft.schedule_start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(draft.schedule_start_date)
    ? draft.schedule_start_date : new Date().toISOString().slice(0, 10)
  return {
    lanes,
    settings: {
      horizon_weeks: 4,
      min_rest_days: Number.isInteger(draft.min_rest_days) ? Math.min(6,Math.max(0,draft.min_rest_days!)) : 2,
      weekly_watch_cap: Number.isInteger(draft.weekly_watch_cap) ? Math.min(7,Math.max(1,draft.weekly_watch_cap!)) : 3,
      schedule_start_date: start,
      include_weekends: draft.include_weekends !== false,
      weekend_structure: STRUCTURES.includes(draft.weekend_structure ?? '') ? draft.weekend_structure : 'per_day',
      weekday_rotation_anchor: Number.isInteger(draft.weekday_rotation_anchor) ? draft.weekday_rotation_anchor! : 0,
      weekend_rotation_anchor: Number.isInteger(draft.weekend_rotation_anchor) ? draft.weekend_rotation_anchor! : 0,
    },
  }
}

