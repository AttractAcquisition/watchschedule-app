import { addDays, isoWeekday } from './fairness_engine.ts'
import type { ScheduleSettings } from './schedule_engine.ts'

type Rules = Pick<ScheduleSettings, 'min_rest_days' | 'weekly_watch_cap' | 'weekend_structure'>
// Each calendar day uses one unit of the rolling cap. A configured block
// counts as one duty for spacing, even when a window cuts through it.
export function restConflict(days: string[], stood: (day: string) => boolean, rules: Rules): string | null {
  const rest = rules.min_rest_days ?? 0
  const cap = rules.weekly_watch_cap ?? 7
  if (!rest && cap === 7) return null
  const block = (d: string) => {
    const first = rules.weekend_structure === 'fri_sat_sun_block' ? 5 : rules.weekend_structure === 'sat_sun_block' ? 6 : 8
    return isoWeekday(d) >= first ? addDays(d, first - isoWeekday(d)) : d
  }
  const proposed = new Set(days)
  const span = Math.max(rest, 6)
  const dates = Array.from({length: 2 * span + days.length}, (_, i) => addDays(days[0], i - span))
  const busy = dates.map(d => proposed.has(d) || stood(d))
  for (const d of days) {
    const i = dates.indexOf(d)
    for (let j = i - rest; j <= i + rest; j++) {
      if (busy[j] && block(d) !== block(dates[j])) return 'Minimum rest conflicts with ' + dates[j]
    }
    for (let j = i - 6; j <= i; j++) {
      if (busy.slice(j, j + 7).filter(Boolean).length > cap) return 'Weekly limit exceeded from ' + dates[j]
    }
  }
  return null
}

export function signedOff(c: { signed_off_on?: string | null; service_breaks?: {start:string;end:string}[] }, date: string) {
  return (!!c.signed_off_on && date > c.signed_off_on) || !!c.service_breaks?.some(b => date >= b.start && date <= b.end)
}
