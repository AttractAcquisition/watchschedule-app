import {expect, it} from 'vitest'
import {watchConflict} from './conflicts'
import type {Assignment, DashboardData} from './useDashboardData'
const data = {crewById:new Map([['a',{signed_off_on:'2027-01-25'}]]), leave:[
  {crew_member_id:'a',start_date:'2027-01-18',end_date:'2027-01-24'}
]} as unknown as DashboardData
const reason=(day:number,id='a')=>watchConflict(data,{crew_id:id,watch_date:'2027-01-'+day} as Assignment)
it('flags the inclusive leave range for the affected person only',()=>{
  expect(reason(17)).toBeUndefined()
  expect(reason(18)).toBe('On leave')
  expect(reason(24)).toBe('On leave')
  expect(reason(22,'b')).toBeUndefined()
})
it('includes the last day aboard, then flags all later assignments',()=>{
  expect(reason(25)).toBeUndefined()
  expect(reason(26)).toBe('Signed off')
})
