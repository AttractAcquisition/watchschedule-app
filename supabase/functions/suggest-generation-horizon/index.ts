import { handlePreflight, json } from '../_shared/cors.ts'
import { rotaContext, loadRotaInputs, loadGlobalBase } from '../_shared/rota_data.ts'
import { validateLanes, type RotaLane } from '../_shared/rota_v2.ts'
import { draftConfig, type HorizonDraft } from '../_shared/horizon_draft.ts'
import { recommendHorizon } from '../_shared/horizon_recommender.ts'
import type { ScheduleSettings } from '../_shared/schedule_engine.ts'

Deno.serve(async req => {
  const pre = handlePreflight(req)
  if (pre) return pre
  try {
    const { admin, vesselId, tier } = await rotaContext(req)
    const body = await req.json().catch(() => ({})) as { draft?: HorizonDraft }
    const inputs = await loadRotaInputs(admin, vesselId)
    let settings: ScheduleSettings & { schedule_start_date: string }
    let lanes: RotaLane[]
    if (body?.draft) {
      ({ settings, lanes } = draftConfig(body.draft))
    } else {
      const { data, error } = await admin.from('watch_settings').select('*').eq('vessel_id', vesselId).maybeSingle()
      if (error || !data) throw new Error('Choose your watch lanes first, then ask for a suggestion.')
      settings = data
      lanes = inputs.lanes
    }
    validateLanes(lanes, tier)
    if (!inputs.crew.some(c => c.eligible && c.department && lanes.some(l => l.departments.includes(c.department!)))) {
      throw new Error('Add crew in the selected departments first.')
    }
    const today = new Date().toISOString().slice(0, 10)
    const { data: existing } = await admin.from('schedules').select('id').eq('vessel_id', vesselId).limit(1)
    const startDate = existing?.length ? today : settings.schedule_start_date
    const base = await loadGlobalBase(admin, vesselId, startDate, inputs)
    return json(req, recommendHorizon({ stoodBefore:base.stoodBefore, startDate, settings, lanes, crew: inputs.crew, base: base.ledger, leave: inputs.leave, charters: inputs.charters, specialExtra: inputs.specialExtra }))
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not calculate a horizon recommendation.'
    return json(req, { error: message }, message === 'Unauthorized' ? 401 : 400)
  }
})
