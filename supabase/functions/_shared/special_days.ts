// Special days (docs/special-days.md, fairness.md §3.1). Pure and framework-free.
// A special day is a captain-configured date that weighs more than its day type.
// The engine only ever sees one thing from this module: `specialExtraFn`, which
// answers "how much extra does a watch on this date add?" (0 for ordinary days).
import { W_SPECIAL_DEFAULT, W_SPECIAL_MAX } from './fairness_constants.ts'

export interface SpecialDayRow {
  month: number // 1-12
  day: number // 1-31
  year: number | null // null = every year
  weight: number // 1.0 = a normal weekday watch
}

/** Presets every new vessel starts with; the captain may remove either. */
export const PRESET_SPECIAL_DAYS = [
  { name: 'Christmas Day', month: 12, day: 25, weight: W_SPECIAL_DEFAULT },
  { name: "New Year's Eve", month: 12, day: 31, weight: W_SPECIAL_DEFAULT },
] as const

/** True if `weight` is a weight a captain may set. */
export const validSpecialWeight = (w: number) => Number.isFinite(w) && w > 1 && w <= W_SPECIAL_MAX

/**
 * date ('YYYY-MM-DD') -> the extra a watch on it adds to burden: (weight - 1) of
 * the heaviest entry covering the date, or 0. Two entries on one date count
 * once, at the heavier weight. Invalid rows are ignored, never thrown on, so a
 * bad row can never stop a rota from generating.
 */
export function specialExtraFn(rows: SpecialDayRow[] | undefined): (date: string) => number {
  const usable = (rows ?? []).filter(r => validSpecialWeight(Number(r.weight)))
  if (!usable.length) return () => 0
  const cache = new Map<string, number>()
  return (date: string) => {
    let extra = cache.get(date)
    if (extra === undefined) {
      const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)), d = Number(date.slice(8, 10))
      extra = 0
      for (const r of usable) {
        if (r.month === m && r.day === d && (r.year === null || r.year === y)) extra = Math.max(extra, Number(r.weight) - 1)
      }
      cache.set(date, extra)
    }
    return extra
  }
}
