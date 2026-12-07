// Special days (docs/special-days.md). Client-side mirror of the matching rule in
// supabase/functions/_shared/special_days.ts — DISPLAY and validation only; the
// engine alone prices them into fairness.
export interface SpecialDay {
  id: string
  name: string
  month: number
  day: number
  year: number | null // null = every year
  weight: number // 1.0 = a normal weekday watch
}

export const SPECIAL_WEIGHT_DEFAULT = 1.5
export const SPECIAL_WEIGHT_MAX = 3

/** The heaviest special day covering `date` ('YYYY-MM-DD'), if any. */
export function specialDayOn(rows: SpecialDay[] | undefined, date: string): SpecialDay | null {
  if (!rows?.length) return null
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)), d = Number(date.slice(8, 10))
  let best: SpecialDay | null = null
  for (const r of rows) {
    if (r.month === m && r.day === d && (r.year === null || r.year === y) && (!best || r.weight > best.weight)) best = r
  }
  return best
}

export type SpecialDayInput = { name: string; date: string; weight: number }
export type SpecialDayErrors = Partial<Record<keyof SpecialDayInput, string>>

export function validateSpecialDay(v: SpecialDayInput): SpecialDayErrors {
  const errors: SpecialDayErrors = {}
  const name = v.name.trim()
  if (name.length < 1 || name.length > 80) errors.name = 'Give the day a name.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || Number.isNaN(Date.parse(v.date))) errors.date = 'Pick a date.'
  if (!Number.isFinite(v.weight) || v.weight <= 1 || v.weight > SPECIAL_WEIGHT_MAX) errors.weight = `Weight must be above 1 and at most ${SPECIAL_WEIGHT_MAX}.`
  return errors
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const describeSpecialDay = (r: Pick<SpecialDay, 'month' | 'day' | 'year'>) =>
  `${r.day} ${MONTHS[r.month - 1]}${r.year ? ` ${r.year}` : ' · every year'}`
