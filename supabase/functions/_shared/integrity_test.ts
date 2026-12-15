import { strict as assert } from 'node:assert'
import { generationWindow, planGlobal, replayGlobal } from './rota_v2.ts'
import { addDays, isoWeekday } from './fairness_engine.ts'
import { restConflict } from './duty_rules.ts'
import type { ScheduleSettings } from './schedule_engine.ts'

const settings: ScheduleSettings = { horizon_weeks: 4, include_weekends: true, weekday_rotation_anchor: 0,
  weekend_rotation_anchor: 0, weekend_structure: 'sat_sun_block', min_rest_days:2, weekly_watch_cap:3 }
const person = (id:string,available_from='2026-11-01') => ({id,department:'deck',eligible:true,available_from})
const crew = Array.from({length:7},(_,i)=>person(String(i)))
const lanes = [{id:'d',label:'Deck',departments:['deck'],position:1}]
const input = {startDate:'2027-01-01',endDate:'2027-01-31',settings,crew,lanes,base:{}}
const key = (a:{crew_id:string;watch_date:string}) => a.crew_id+':'+a.watch_date
function verify(plan:ReturnType<typeof planGlobal>,rules:ScheduleSettings) {
  const keys = new Set(plan.assignments.map(key))
  assert.equal(keys.size,plan.assignments.length)
  for(const a of plan.assignments) {
    assert.equal(restConflict([a.watch_date],d => keys.has(a.crew_id+':'+d),rules),null)
  }
  assert.ok(Math.abs(plan.scores.reduce((s,r)=>s+r.deviation,0)) < 0.00001)
}
Deno.test('January partial generation preserves fair service and gives a new joiner no historical debt',()=>{
  const jan = planGlobal(input)
  assert.equal(jan.gaps.length,0)
  const startDate='2027-01-15'
  const past=jan.assignments.filter(a=>a.watch_date<startDate)
  const base=replayGlobal({},past,jan.opportunities.filter(a=>a.watch_date<startDate))
  const partial={...input,base,startDate,stoodBefore:new Set(past.map(key)),crew:[...crew,person('new',startDate)]}
  const p=planGlobal(partial)
  assert.deepEqual(p,planGlobal(partial))
  verify(p,settings)
  assert.equal(p.gaps.length,0)
  assert.ok(p.ledger.new.total_watches<=3)
  assert.ok(p.assignments.every(a=>a.watch_date>=startDate))
  const leave=[{crew_id:'1',start:'2027-01-18',end:'2027-01-24'}]
  const q=planGlobal({...partial,leave})
  assert.equal(q.assignments.some(a=>a.crew_id==='1' && a.watch_date>=leave[0].start && a.watch_date<=leave[0].end),false)
  assert.equal(p.ledger['1'].weekday_opportunities-q.ledger['1'].weekday_opportunities,5)
  verify(q,settings)
  const off=planGlobal({...partial,leave,crew:partial.crew.map(c=>({...c,eligible:c.id!=='new'}))})
  assert.ok(!off.assignments.some(a=>a.crew_id==='new'))
})
Deno.test('both boundaries, fixed duty conflicts, sign-off and weekly caps cannot silently relax',()=>{
  const day={...input,startDate:'2027-01-20',endDate:'2027-01-20',crew:[person('1')]}
  const stoodBefore=new Set(['1:2027-01-18'])
  assert.equal(planGlobal({...day,stoodBefore}).gaps.length,1)
  assert.throws(()=>planGlobal({...day,stoodBefore,pins:[{crew_id:'1',watch_date:day.startDate,lane_id:'d'}]}),/Fixed watch/)
  const future={crew_id:'1',watch_date:'2027-01-22',lane_id:'d',is_friday:true,day_type:'weekday' as const}
  assert.equal(planGlobal({...day,retained:{assignments:[future],opportunities:[future]}}).gaps.length,1)
  assert.equal(planGlobal({...day,crew:[{...person('1'),signed_off_on:'2027-01-19'}]}).gaps.length,1)
  assert.equal(planGlobal({...day,crew:[{...person('1'),service_breaks:[{start:'2027-01-19',end:'2027-01-21'}]}]}).gaps.length,1)
  assert.match(restConflict([day.startDate],d=>['2027-01-15','2027-01-16','2027-01-17'].includes(d),settings)!,/Weekly/)
})
Deno.test('one-off range protects past dates',()=>{
  const saved={generation_mode:'weeks' as const,schedule_start_date:'2026-12-01'}
  assert.equal(generationWindow({...saved,generation_mode:'range',generation_start_date:'2026-12-01',generation_end_date:'2027-01-31'},'2026-12-15',false).start,'2026-12-15')
  assert.equal(saved.generation_mode,'weeks')
})
Deno.test('1000 deterministic synthetic windows with leave, special days and overlapping lanes',()=>{
  for(let i=0;i<1000;i++){
    const startDate=addDays(input.startDate,i)
    const rules={...settings,min_rest_days:i%4,weekly_watch_cap:2+i%5,weekend_structure:(['sat_sun_block','per_day','fri_sat_sun_block'] as const)[i%3]}
    const args={...input,startDate,endDate:addDays(startDate,6+i%9),settings:rules,crew:crew.slice(0,2+i%6),
      lanes:i%5 ? lanes : [...lanes,{...lanes[0],id:'e',position:2}],
      specialExtra:(d:string)=>isoWeekday(d)===3 ? 0.5 : 0,
      leave:[{crew_id:'0',start:startDate,end:addDays(startDate,2)}]}
    const p=planGlobal(args)
    verify(p,rules)
    assert.deepEqual(p.assignments,planGlobal({...args,crew:[...args.crew].reverse()}).assignments)
  }
})
