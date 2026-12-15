// V2: lane membership restricts candidacy; one vessel-wide ledger tracks service.
import { restConflict, signedOff } from './duty_rules.ts'
import { W_WEEKDAY, W_FRIDAY, W_WEEKEND, EPSILON, K } from './fairness_constants.ts'
import { burden, addDays, isoWeekday, zeroEntry, updateLedger, selectionCost, computeFairnessScore, type Ledger, type LedgerEntry } from './fairness_engine.ts'
import { makeAvailability, type Crew, type LeaveRange, type CharterRange, type ScheduleSettings, type PlannedAssignment } from './schedule_engine.ts'
import { pinnedCrewForBlock, type EnginePin } from './watch_pins.ts'

export const DEPARTMENTS = ['deck', 'interior', 'engineering', 'officer'] as const

// fairness.md rule 1c keys same-week weekday spacing by ISO week, and the
// Monday that opens the week is the cheapest stable name for it: one string
// compare, no year/week arithmetic, and no week-53 edge to get wrong.
export const isoWeekKey = (date: string) => addDays(date, 1 - isoWeekday(date))
export interface RotaLane { id: string; label: string; departments: string[]; position: number }
export interface Opportunity { crew_id: string; watch_date: string; estimated?: boolean; lane_ids?: string[] }
export interface ScheduleVersion { id: string; start_date: string; end_date: string; generated_at: string; engine_version?: number }
export interface HistoricalAssignment extends PlannedAssignment { schedule_id: string }
export interface HistoricalOpportunity extends Opportunity { schedule_id: string }
export interface SeedRecord { crew_id: string; watch_date: string; assigned: boolean }
export function seedHistory(records: SeedRecord[], before: string) {
  const unique = new Map<string, SeedRecord>()
  for (const record of records) {
    if (record.watch_date >= before) continue
    const key = record.crew_id + ':' + record.watch_date
    unique.set(key, { ...record, assigned: record.assigned || !!unique.get(key)?.assigned })
  }
  const opportunities: Opportunity[] = [...unique.values()]
  const assignments: PlannedAssignment[] = [...unique.values()].filter(r => r.assigned).map(r => ({
    crew_id: r.crew_id, watch_date: r.watch_date, lane_id: 'import',
    day_type: isoWeekday(r.watch_date) >= 6 ? 'weekend' : 'weekday',
    is_friday: isoWeekday(r.watch_date) === 5,
  }))
  return { opportunities, assignments }
}
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const dayDiff = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000)
export const MAX_WINDOW_DAYS = 91
// schedule.md §5.1 — one cap in every shape. An explicit endDate wins over
// horizon_weeks; both are clamped here, so stored dates are never trusted.
export function generationEnd(startDate: string, horizonWeeks: number, endDate?: string | null) {
  const weeks = Math.max(1, Math.min(13, Math.trunc(horizonWeeks) || 1))
  const capped = addDays(startDate, MAX_WINDOW_DAYS - 1)
  const end = endDate ? (endDate < startDate ? startDate : endDate) : addDays(startDate, weeks * 7 - 1)
  return end > capped ? capped : end
}
export const spanWeeks = (startDate: string, end: string) =>
  Math.max(1, Math.min(13, Math.ceil((dayDiff(startDate, end) + 1) / 7)))

export interface WindowSettings {
  generation_mode?: 'weeks' | 'month' | 'range' | null
  generation_start_date?: string | null
  generation_end_date?: string | null
  schedule_start_date: string
}
// schedule.md §5.1. firstRun = no schedule exists yet and this is not an
// explicit regenerate, the only case that honours schedule_start_date. A month
// or range is taken as given, except that a window already begun clamps to
// today: no regeneration ever rewrites duty already stood. Starting in the
// future is allowed — that is planning ahead, not an error.
export function generationWindow(settings: WindowSettings, today: string, firstRun: boolean) {
  if ((settings.generation_mode ?? 'weeks') === 'weeks') {
    return { start: firstRun ? settings.schedule_start_date : today, endDate: null as string | null }
  }
  const from = settings.generation_start_date
  const to = settings.generation_end_date
  if (!from || !to) throw new Error('Set a start and end date for the generation window.')
  if (to < today) throw new Error('That generation window has already passed. Pick one that ends today or later.')
  return { start: from < today ? today : from, endDate: to }
}
export const laneLimit = (tier: string) => ({ solo: 1, dual: 2, triple: 3 })[tier] ?? 0

export function validateLanes(lanes: RotaLane[], tier: string) {
  if (!lanes.length || lanes.length > laneLimit(tier)) throw new Error('Active lane count exceeds your subscription or is empty.')
  if (new Set(lanes.map(l => l.id)).size !== lanes.length) throw new Error('Duplicate lane.')
  for (const lane of lanes) {
    if (!lane.departments.length || new Set(lane.departments).size !== lane.departments.length || lane.departments.some(d => !(DEPARTMENTS as readonly string[]).includes(d))) throw new Error('Every lane needs a valid department pool.')
  }
}

export function addOpportunity(ledger: Ledger, o: Opportunity) {
  const e = ledger[o.crew_id] ?? (ledger[o.crew_id] = zeroEntry(o.crew_id))
  const wd = isoWeekday(o.watch_date)
  if (wd >= 6) e.weekend_opportunities++
  else { e.weekday_opportunities++; if (wd === 5) e.friday_opportunities++ }
}

// A duty earns expected points only for the people who could cover its
// lane on that date. Earlier snapshots only recorded the vessel-wide pool.
function weight(date: string, extra?: (date: string) => number) {
  const wd = isoWeekday(date)
  return (wd >= 6 ? W_WEEKEND : wd === 5 ? W_FRIDAY : W_WEEKDAY) + (extra?.(date) ?? 0)
}
export const balanceOf = (entry: LedgerEntry) => burden(entry) - (entry.expected ?? burden(entry))
function accrue(ledger: Ledger, ids: string[], points: number) {
  for (const id of ids) {
    const e = ledger[id] ??= zeroEntry(id)
    e.expected = (e.expected ?? burden(e)) + points / ids.length
  }
}

export function replayGlobal(seed: Ledger, assignments: PlannedAssignment[], opportunities: Opportunity[], specialExtra?: (date: string) => number): Ledger {
  const ledger: Ledger = Object.fromEntries(Object.entries(seed).map(([id, e]) => [id, { ...e }]))
  // Legacy opening totals have no daily pools. Allocate their existing
  // burden proportionally to their recorded opportunities once, on replay.
  const opening = Object.values(ledger).filter(e => e.expected === undefined && e.weekday_opportunities + e.weekend_opportunities > 0)
  const total = opening.reduce((sum,e) => sum + burden(e),0)
  const count = opening.reduce((sum,e) => sum + e.weekday_opportunities + e.weekend_opportunities,0)
  for (const e of opening) e.expected = total * (e.weekday_opportunities + e.weekend_opportunities) / count
  const seen = new Set<string>()
  for (const o of opportunities) {
    const key = `${o.crew_id}:${o.watch_date}`
    if (!seen.has(key)) { addOpportunity(ledger, o); seen.add(key) }
  }
  const pools = new Map<string, Map<string, Opportunity>>()
  for (const o of opportunities) {
    const pool = pools.get(o.watch_date) ?? new Map<string, Opportunity>()
    if (!pool.has(o.crew_id) || o.lane_ids) pool.set(o.crew_id, o)
    pools.set(o.watch_date, pool)
  }
  seen.clear()
  for (const a of [...assignments].sort((a, b) => cmp(a.watch_date, b.watch_date) || cmp(a.crew_id, b.crew_id))) {
    const key = `${a.crew_id}:${a.watch_date}`
    if (seen.has(key)) continue
    seen.add(key)
    const pool = [...(pools.get(a.watch_date)?.values() ?? [])]
      .filter(o => !o.lane_ids || o.lane_ids.includes(a.lane_id)).map(o => o.crew_id)
    accrue(ledger, [...new Set([...pool, a.crew_id])], weight(a.watch_date, specialExtra))
    updateLedger({ id: a.lane_id, kind: 'dept', department: null, pool: [] }, a.crew_id, a.watch_date, a.day_type, a.is_friday, ledger, specialExtra?.(a.watch_date) ?? 0)
  }
  return ledger
}

// Which stored version owns a date: the newest generation that ACTUALLY COVERS
// it (24 November 2026).
//
// This reverses the former "a newer regeneration supersedes the older future,
// even if its horizon shrinks" rule, which stopped at the newest version
// starting on or before the date and dropped the date entirely if that version
// ended earlier. Regenerate 5-15 Nov over a 1-30 Nov schedule and 16-30 Nov
// were silently retired: gone from the calendar, and uncounted by fairness even
// though they stayed rostered and the crew still stood them.
//
// Narrowing a window now re-plans only the days inside it. Days the older
// generation still covers keep its plan, stay visible, and keep counting. The
// captain shortens a window to re-plan a stretch, not to delete the rest.
//
// SEAM: app/src/lib/canonicalRota.ts implements the same rule for the calendar.
// Change one, change both, or the calendar and the scores will disagree.
export function versionOwner(versions: ScheduleVersion[]): (date: string) => string | null {
  const ordered = [...versions].sort((a, b) => cmp(b.generated_at, a.generated_at) || cmp(b.id, a.id))
  const cache = new Map<string, string | null>()
  return (date: string) => {
    if (!cache.has(date)) {
      const v = ordered.find(s => s.start_date <= date && date <= s.end_date)
      cache.set(date, v ? v.id : null)
    }
    return cache.get(date)!
  }
}

export function canonicalHistory(versions: ScheduleVersion[], assignments: HistoricalAssignment[], opportunities: HistoricalOpportunity[], before: string, after?: string) {
  const winner = versionOwner(versions)
  const owns = (r: { watch_date: string; schedule_id: string }) => winner(r.watch_date) === r.schedule_id
  // `after` is the end of the window a run is about to plan. Canonical days
  // BEYOND it belong to an older generation that still covers them: retained,
  // not re-planned. Generation folds them into the scores it publishes, so the
  // ledger describes the whole rota rather than only the part just rebuilt.
  const retained = (r: { watch_date: string; schedule_id: string }) => after !== undefined && r.watch_date > after && owns(r)
  return {
    assignments: assignments.filter(a => a.watch_date < before && owns(a)),
    opportunities: opportunities.filter(o => o.watch_date < before && owns(o)),
    retainedAssignments: assignments.filter(retained),
    retainedOpportunities: opportunities.filter(retained),
  }
}

export function globalScores(ledger: Ledger, ids: string[]) {
  const entries = [...new Set(ids)].sort(cmp).map(id => ledger[id] ?? zeroEntry(id))
  if (entries.some(e => e.expected !== undefined)) {
    const spread = Math.max(EPSILON, Math.sqrt(entries.reduce((sum,e) => sum + balanceOf(e)**2, 0) / Math.max(1, entries.filter(e => e.weekday_opportunities + e.weekend_opportunities).length)))
    return entries.map(e => {
      const deviation = Number(balanceOf(e).toFixed(8))
      return { ...e, deviation, balance: deviation > 0 ? 'over' : deviation < 0 ? 'under' : 'balanced',
        fairness_score: e.weekday_opportunities + e.weekend_opportunities ? Math.max(0,100 - K * Math.abs(deviation) / spread) : null }
    })
  }
  return computeFairnessScore(entries).map(s => ({
    ...(ledger[s.crew_id] ?? zeroEntry(s.crew_id)),
    fairness_score: (ledger[s.crew_id]?.weekday_opportunities ?? 0) + (ledger[s.crew_id]?.weekend_opportunities ?? 0) > 0 ? s.score : null,
    deviation: s.deviation, balance: s.over ? 'over' : s.deviation < 0 ? 'under' : 'balanced',
  }))
}

export function planGlobal(input: { stoodBefore?: Set<string>; startDate: string; settings: ScheduleSettings; lanes: RotaLane[]; crew: Crew[]; base: Ledger; leave?: LeaveRange[]; charters?: CharterRange[]; endDate?: string | null; pins?: EnginePin[]; retained?: { assignments: PlannedAssignment[]; opportunities: Opportunity[] }; weekdayWeeks?: string[]; lastFriday?: Record<string, string>; weekdayHistory?: string[]; specialExtra?: (date: string) => number }) {
  const lanes = [...input.lanes].sort((a, b) => a.position - b.position || cmp(a.id, b.id))
  const ledger: Ledger = Object.fromEntries(Object.entries(input.base).map(([id, e]) => [id, { ...e }]))
  const end = generationEnd(input.startDate, input.settings.horizon_weeks, input.endDate)
  // Derived descriptor of the span for the schedules row; start/end are authoritative.
  const horizon = spanWeeks(input.startDate, end)
  const available = makeAvailability(input.crew, input.leave ?? [])
  const pools = lanes.map(l => input.crew.filter(c => c.eligible && c.department && l.departments.includes(c.department)).map(c => c.id).sort(cmp))
  // docs/fixed-watches.md — a pinned crew member stands a watch, so they are
  // scored even when no lane pool would have drawn on them. Same reasoning as
  // the manual override's consented out-of-pool assignee.
  const crewIds = new Set(input.crew.map(c => c.id))
  const pins = (input.pins ?? []).filter(p => crewIds.has(p.crew_id) && lanes.some(l => l.id === p.lane_id))
  // A pin is a FACT, and docs/fixed-watches.md counts "another pin" among the
  // facts the neighbour rules respect. Generation checked only BACKWARDS —
  // what the ledger and this run had already stood — so it never saw a pin
  // sitting on the day after the one it was filling. Pin someone to a Saturday
  // and the engine would hand them the Friday before it, breaking the
  // Friday-into-weekend rule with a clean alternative going spare and nobody
  // ever consenting, because at pin time the Friday was not yet a fact either.
  const pinnedOn = new Map<string, Set<string>>()
  for (const p of pins) {
    const at = pinnedOn.get(p.watch_date) ?? new Set<string>()
    at.add(p.crew_id)
    pinnedOn.set(p.watch_date, at)
  }
  const isPinnedOn = (crewId: string, date: string) => !!pinnedOn.get(date)?.has(crewId)
  const participants = [...new Set([...pools.flat(), ...pins.map(p => p.crew_id)])].sort(cmp)
  const assignments: PlannedAssignment[] = []
  const opportunities: Opportunity[] = []
  const events: { lane_id: string; crew_id: string | null; watch_date: string; reason_code: string; detail: unknown }[] = []
  const scheduled = (d: string) => d <= end && !(isoWeekday(d) >= 6 && !input.settings.include_weekends) && !(input.charters ?? []).some(c => c.start <= d && d <= c.end)
  const covered = new Set<string>()
  // Who stood which date in THIS run — carries the Friday-to-weekend exclusion
  // across the block loop; dates before the window come from the ledger instead.
  const stood = new Set<string>()
  const modern = input.settings.min_rest_days != null
  const projected = replayGlobal(input.base, input.retained?.assignments ?? [], input.retained?.opportunities ?? [], input.specialExtra)
  const fixed = new Set(input.retained?.assignments.map(a => a.crew_id + ':' + a.watch_date))
  const structure = input.settings.weekend_structure ?? 'per_day'
  // The Monday rule reads the weekend BEFORE it. Planning no longer runs in date
  // order, so `last_weekend_date` on the live ledger may already have been moved
  // forward by a weekend this run placed later in the week. The incoming value is
  // the only dependable record of what happened before the window; inside it,
  // `stood` is exact. Checked against both, never against the moving ledger.
  const baseWeekend: Record<string, string | null> = {}
  for (const [id, e] of Object.entries(input.base)) baseWeekend[id] = e.last_weekend_date
  // docs/schedule.md §5 — within an ISO week days are decided by SCARCITY, not by
  // date: the weekend block, then Friday, then Monday, then Tue/Wed/Thu. Filling
  // Mon→Fri in order made rule 1c eat the pool and leave Friday as the residue,
  // so the one watch W_FRIDAY_SELECT exists to spread was the one with no choice
  // left. The scarce, heavily weighted days now pick from the whole pool and the
  // unconstrained midweek fills around them. Under fri_sat_sun_block the Friday
  // leads its own block, so it sorts with the weekend rather than after it.
  const scarcity = (d: string) => {
    const wd = isoWeekday(d)
    if (wd >= 6) return 0
    if (wd === 5) return structure === 'fri_sat_sun_block' ? 0 : 1
    return wd === 1 ? 2 : 3
  }
  const orderedDates: string[] = []
  for (let w = isoWeekKey(input.startDate); w <= end; w = addDays(w, 7)) {
    orderedDates.push(...Array.from({ length: 7 }, (_, i) => addDays(w, i))
      .filter(d => d >= input.startDate && d <= end)
      .sort((a, b) => scarcity(a) - scarcity(b) || cmp(a, b)))
  }
  const blockDays = (date: string) => {
    const wd = isoWeekday(date)
    const length = structure === 'fri_sat_sun_block' && wd === 5 ? 3 : structure !== 'per_day' && wd === 6 ? 2 : 1
    return Array.from({length}, (_,i) => addDays(date,i)).filter(scheduled)
  }
  // Reserve whole fixed blocks before any automatic choice.
  const reserved = new Set<string>()
  for (const d of orderedDates) {
    if (!scheduled(d) || reserved.has(d)) continue
    const days = blockDays(d)
    days.forEach(day => reserved.add(day))
    for (const lane of lanes) {
      const id = pinnedCrewForBlock(pins, lane.id, days)
      if (id) days.forEach(day => fixed.add(id + ':' + day))
    }
  }
  const conflict = (id: string, days: string[]) => restConflict(days, d => {
    const key = id + ':' + d
    return stood.has(key) || fixed.has(key) || !!input.stoodBefore?.has(key) || input.base[id]?.last_watch_date === d
  }, input.settings)
  // fairness.md rule 1c: at most one weekday watch per crew member per ISO
  // week. Keyed `crewId:weekMonday`. Seeded with the weeks already spoken for
  // OUTSIDE this window — history behind it, a retained tail ahead of it — so
  // a window that begins or ends midweek still spaces that partial week. Those
  // are rostered facts, exactly as a pin is; see docs/fixed-watches.md.
  const weekdayWeeks = new Set<string>(input.weekdayWeeks ?? [])
  // The Friday queue: when turn counts are level, whoever stood one longest
  // ago goes first. Never having stood one sorts ahead of everybody.
  const lastFriday: Record<string, string> = { ...(input.lastFriday ?? {}) }
  // fairness.md §8 rule 2d — back-to-back days. Days already rostered OUTSIDE
  // this window count as facts on the footing a pin has: the retained tail
  // ahead of it here, and the day before the window via the incoming ledger.
  const retainedOn = new Set((input.retained?.assignments ?? []).map(a => a.crew_id + ':' + a.watch_date))
  // fairness.md §7 weekday variety (28 November 2026). Mon–Thu watches already
  // rostered outside this window — history behind it, the retained tail ahead
  // — as 'crewId:date'. Facts, on the footing rules 1c and 2d use.
  const weekdayFacts = new Set(input.weekdayHistory ?? [])
  for (const a of input.retained?.assignments ?? []) if (isoWeekday(a.watch_date) <= 4) weekdayFacts.add(a.crew_id + ':' + a.watch_date)
  // How many of the same weekday, in the four weeks either side, a crew member
  // already stands. Monday to Thursday only: Friday has its own queue, and the
  // weekend is its own rotation.
  const VARIETY_WEEKS = 2
  const sameWeekdayCount = (id: string, date: string) => {
    if (isoWeekday(date) > 4) return 0
    let n = 0
    for (let k = 1; k <= VARIETY_WEEKS; k++) for (const d of [addDays(date, -7 * k), addDays(date, 7 * k)]) {
      if (stood.has(id + ':' + d) || weekdayFacts.has(id + ':' + d)) n++
    }
    return n
  }
  // docs/fairness.md §7 — the captain's "who goes first" order. When set, it
  // breaks ties among crew the fairness cost rates as equally owed (and is the
  // last-resort order too), so whoever is listed first carries the extra watch
  // when a window does not divide evenly. Crew missing
  // from the list (added since it was saved) follow it in id order; ids no
  // longer aboard are ignored. It never outranks the fairness cost, so it
  // cannot widen the gap beyond what the engine already allows — it only
  // chooses who stands on the heavy side of it. Anchors apply only while no
  // order is set.
  const priorityRank: Map<string, number> | null = input.settings.rota_priority?.length
    ? (() => {
        const listed = input.settings.rota_priority!.filter((id, i, all) => participants.includes(id) && all.indexOf(id) === i)
        const rest = participants.filter(id => !listed.includes(id))
        return new Map([...listed, ...rest].map((id, i) => [id, i]))
      })()
    : null
  // Ranked straight after `cost`, ahead of the "fewest total" tie-break: among
  // crew the fairness cost rates as equally owed, the captain's order decides.
  // Measured, not assumed — as the final key it reached the listed person only
  // 63% of the time, because `total` had already spread the remainder; here the
  // first-listed carries the most in ~86% of month-long rotas and the worst
  // cumulative spread over six months is unchanged (3 either way). Zero for
  // everyone when no order is set, so every existing vessel is unaffected.
  const priorityOf = (id: string) => priorityRank?.get(id) ?? 0
  for (const date of orderedDates) {
    if (!scheduled(date) || covered.has(date)) continue
    const wd = isoWeekday(date)
    const days = blockDays(date)
    const blockPools = pools.map(pool => pool.filter(id => days.every(d => available(id, d))))
    // Who the captain fixed to each lane for this block. A pin overrides pool
    // membership and availability — it was made deliberately, and anything it
    // breaks has already been consented to before generation was allowed to run.
    const blockPins = lanes.map(lane => pinnedCrewForBlock(pins, lane.id, days))
    const pinnedHere = blockPins.filter((id): id is string => !!id)
    // The pinned crew member gains the opportunity too: they were available to
    // stand it, and without the denominator the burden rate is meaningless.
    for (const id of new Set([...blockPools.flat(), ...pinnedHere])) for (const d of days) {
      const o: Opportunity = { crew_id: id, watch_date: d }
      if (modern) o.lane_ids = lanes.filter((_,i) => blockPools[i].includes(id) || blockPins[i] === id).map(l => l.id)
      opportunities.push(o); addOpportunity(ledger, o)
    }
    const blockWeight = days.reduce((sum,d) => sum + weight(d,input.specialExtra),0)
    const shares = blockPools.map((pool,i) => [...new Set([...pool, ...(blockPins[i] ? [blockPins[i]!] : [])])])
    if (modern) {
      for (const pool of shares) accrue(projected, pool, blockWeight)
      for (const id of pinnedHere) {
        const person = input.crew.find(c => c.id === id)!
        const problem = conflict(id,days)
        if (problem || days.some(d => signedOff(person,d))) throw new Error('Fixed watch on ' + date + ': ' + (problem ?? 'Crew signed off'))
      }
    }
    const dayType = wd >= 6 ? 'weekend' : 'weekday'
    const flat = participants.every(id => !(ledger[id]?.[dayType === 'weekend' ? 'weekend_watches' : 'weekday_watches']))
    const tieRank = priorityRank ?? (() => {
      const anchor = flat ? (dayType === 'weekend' ? input.settings.weekend_rotation_anchor : input.settings.weekday_rotation_anchor) : 0
      const tieIds = [...participants].sort(cmp)
      const rotatedIds = [...tieIds.slice(anchor % (tieIds.length || 1)), ...tieIds.slice(0, anchor % (tieIds.length || 1))]
      return new Map(rotatedIds.map((id, i) => [id, i]))
    })()
    // fairness.md rule 1b: nobody stands a Fri -> Sun run. The Friday of this
    // weekend is date-1 (Sat) or date-2 (Sun); fri_sat_sun_block is exempt,
    // since there the Friday is the block's own lead day.
    const weekendFriday = structure !== 'fri_sat_sun_block' && wd >= 6 ? addDays(date, wd === 6 ? -1 : -2) : null
    const stoodWeekendFriday = (id: string) =>
      !!weekendFriday && (stood.has(id + ':' + weekendFriday) || ledger[id]?.last_watch_date === weekendFriday)
    // Forward-looking halves of the same two rules, against pins only — the one
    // kind of future this run can know. Filling a Friday, a pin on either day
    // of the weekend it leads into is the same violation seen from the other
    // side; filling a weekend, a pin on the Monday after it likewise.
    const weekendAfterFriday = structure !== 'fri_sat_sun_block' && wd === 5
      ? [addDays(date, 1), addDays(date, 2)] : []
    const mondayAfterBlock = wd >= 6 ? addDays(days[days.length - 1], 1) : null
    // Only a pin that will actually be STOOD counts. A pin on a day the
    // schedule never covers — weekends off, a charter pause — is inert, and
    // docs/fixed-watches.md is explicit that an inert pin is not a fact for
    // anyone else. Without this guard a dormant weekend pin would silently
    // reshuffle the Friday before it.
    // Rule 1b used to be a pure lookback: the weekend was filled after its
    // Friday, so it dropped whoever had just stood it. The weekend is now
    // decided FIRST, so the same single constraint is evaluated from the other
    // side — the Friday drops whoever already holds the weekend it leads into.
    // A watch this run has placed is a fact in exactly the way a pin is.
    const pinnedIntoWeekend = (id: string) =>
      weekendAfterFriday.some(d => scheduled(d) && (isPinnedOn(id, d) || stood.has(id + ':' + d)))
    // A block can straddle the weekday/weekend line (fri_sat_sun_block leads
    // on a Friday), so the rule follows the DAYS, not the block's lead day.
    // Weekend days are neither checked nor counted: the two rotations are
    // independent, and a weekend must never block the week around it.
    const blockWeeks = [...new Set(days.filter(d => isoWeekday(d) < 6).map(isoWeekKey))]
    const secondWeekdayThisWeek = (id: string) => blockWeeks.some(w => weekdayWeeks.has(id + ':' + w))
    // fairness.md §8 rule 2d (28 November 2026). When a rule above has to bend,
    // bend it AWAY from the day either side. The three exclusions between them
    // already forbid every weekday-touching back-to-back a clean candidate could
    // form (Sun->Mon is rule 1, Fri->Sat rule 1b, any two weekdays rule 1c), so
    // only a RELAXED candidate can ever be adjacent — and among relaxed
    // candidates the engine used to choose by cost alone, which is how a forced
    // weekday repeat landed on Wed AND Thu when Mon AND Thu was free. Sat<->Sun
    // is not a neighbour pair here: the weekend is its own rotation, and under
    // the block structures it is one watch. Checked both ways against what this
    // run has placed and against facts (pins, the day before the window, the
    // retained tail), never against days still to be decided — the same footing
    // as rules 1, 1b and 1c, so the decision order cannot change the answer.
    const neighbours = [addDays(days[0], -1), addDays(days[days.length - 1], 1)]
      .filter((n, i) => !(isoWeekday(n) >= 6 && isoWeekday(i === 0 ? days[0] : days[days.length - 1]) >= 6))
    const standsNextTo = (id: string) => neighbours.some(n =>
      stood.has(id + ':' + n)
      || (scheduled(n) && isPinnedOn(id, n))
      || (n < input.startDate && input.base[id]?.last_watch_date === n)
      || retainedOn.has(id + ':' + n))
    const pinnedOnFollowingMonday = (id: string) =>
      !!mondayAfterBlock && isoWeekday(mondayAfterBlock) === 1
      && scheduled(mondayAfterBlock) && isPinnedOn(id, mondayAfterBlock)
    // Friday turns are measured against the Fridays each person was ABOARD for
    // (fairness.md Step B, 29 November 2026). The vessel's Friday rate is
    // Fridays stood per Friday available, across everyone; a crew member's
    // "turns" are the Fridays they stood minus the share their own available
    // Fridays would earn at that rate, rounded to whole turns. When everyone has
    // been aboard for the same Fridays the expected share is identical for all,
    // so the order is exactly the old raw count. Leave stops a person's share
    // accruing: back from three months away they are level, not three turns
    // behind and owed every Friday in a row. Computed only on a Friday.
    const fridayRate = (() => {
      if (wd !== 5) return 0
      let stoodFridays = 0, availableFridays = 0
      for (const id of participants) {
        const e = ledger[id]
        if (!e) continue
        stoodFridays += e.friday_watches
        availableFridays += e.friday_opportunities
      }
      return availableFridays > 0 ? stoodFridays / availableFridays : 0
    })()
    const fridayTurns = (e: LedgerEntry) => Math.floor(e.friday_watches - e.friday_opportunities * fridayRate + 0.5 + 1e-9)
    type Candidate = { id: string; relaxed: number; adjacent: number; sameWeekday: number; relaxedKind: 'monday' | 'friday' | 'week' | null; fridayTurn: number; fridayQueue: string; cost: number; total: number; scarce: number; last: string; consecutive: number }
    const compare = (a: Candidate, b: Candidate) => a.relaxed - b.relaxed || a.adjacent - b.adjacent || (modern ? a.cost - b.cost : 0) || a.fridayTurn - b.fridayTurn || cmp(a.fridayQueue, b.fridayQueue) || a.sameWeekday - b.sameWeekday || a.cost - b.cost || priorityOf(a.id) - priorityOf(b.id) || a.total - b.total || a.scarce - b.scarce || cmp(a.last, b.last) || a.consecutive - b.consecutive || tieRank.get(a.id)! - tieRank.get(b.id)!
    const rank = (id: string): Candidate => {
      const e = ledger[id] ?? zeroEntry(id)
      // At most one exclusion is ever in force: a Monday is never a weekend day.
      const priorWeekend = [addDays(date, -1), addDays(date, -2)]
      const mondayAfterWeekend = (wd === 1 && priorWeekend.some(d => stood.has(id + ':' + d) || baseWeekend[id] === d))
        || pinnedOnFollowingMonday(id)
      const fridayIntoWeekend = stoodWeekendFriday(id) || pinnedIntoWeekend(id)
      // Rule 1c. It can coincide with the Friday rule on a Friday (never with
      // the Monday rule — a Monday opens its own ISO week, so no weekday
      // precedes it there). When it does, the event names the neighbour rule:
      // the stronger violation, and the one a captain recognises.
      const weekdayRepeat = secondWeekdayThisWeek(id)
      return {
        id,
        // fairness.md Step B — Friday is a rota, so whose TURN it is comes
        // before how much anyone is carrying. Everyone stands one before
        // anyone stands a second; `cost` then decides between equal turns,
        // which is where "who is carrying least overall" comes back in.
        // Cumulative, so a turn taken last month still counts this month —
        // measured against the Fridays this person was aboard for (above).
        // Zero on every other day, so no other decision is affected.
        fridayTurn: wd === 5 ? fridayTurns(ledger[id] ?? zeroEntry(id)) : 0,
        // Equal turns -> back of the queue. Silvio stood 18 Dec, so on 25 Dec
        // he sorts behind everyone whose last Friday is older, which is what
        // stopped two Fridays running. Empty = never stood one = first.
        fridayQueue: modern && (wd === 5 || wd >= 6)
          ? ((wd === 5 ? lastFriday[id] : e.last_weekend_date) ?? input.crew.find(c => c.id === id)?.available_from ?? '')
          : wd === 5 ? (lastFriday[id] ?? '') : '',
        // Weekday variety: prefer someone who is not already on this weekday in
        // the surrounding weeks. Zero on Fri/Sat/Sun and for blocks.
        // Only among candidates who break no rule: when a rule has to bend (a
        // pool too small for one weekday each), who takes the forced extra
        // stays a fairness decision — variety must not steer it.
        sameWeekday: days.length === 1 && !(mondayAfterWeekend || fridayIntoWeekend || weekdayRepeat) ? sameWeekdayCount(id, date) : 0,
        relaxed: mondayAfterWeekend || fridayIntoWeekend || weekdayRepeat ? 1 : 0,
        // Only meaningful when relaxed (see standsNextTo); kept as its own key
        // so a clean candidate's ranking is untouched by it.
        adjacent: (mondayAfterWeekend || fridayIntoWeekend || weekdayRepeat) && standsNextTo(id) ? 1 : 0,
        relaxedKind: mondayAfterWeekend ? 'monday' as const : fridayIntoWeekend ? 'friday' as const : weekdayRepeat ? 'week' as const : null,
        cost: modern ? Number(balanceOf(projected[id]).toFixed(8)) : days.reduce((sum, d) => sum + selectionCost(e, d, isoWeekday(d) >= 6 ? 'weekend' : 'weekday', isoWeekday(d) === 5), 0),
        total: e.total_watches, scarce: wd >= 6 ? e.weekend_watches : wd === 5 ? e.friday_watches : 0,
        last: e.last_watch_date ?? '', consecutive: e.consecutive_run,
      }
    }
    const restBlocked = new Set([...new Set(blockPools.flat())].filter(id => conflict(id,days)))
    const candidates = blockPools.map(pool => {
      const ranked = pool.filter(id => !restBlocked.has(id)).map(rank).sort(compare)
      // With at most N lanes only N-1 people can be occupied elsewhere. Keeping
      // the N best in each constraint class preserves the optimal matching.
      // Back-to-back is its own class too, so a non-adjacent relaxed candidate is
      // never cut from the shortlist by a cheaper adjacent one.
      return [[0, 0], [1, 0], [1, 1]].flatMap(([relaxed, adjacent]) =>
        ranked.filter(c => c.relaxed === relaxed && c.adjacent === adjacent).slice(0, lanes.length))
    })
    const forced = blockPins.map(id => (id ? rank(id) : null))
    type Match = { picks: (Candidate | null)[]; filled: number; relaxed: number; adjacent: number; cost: number }
    let best: Match | null = null
    const better = (a: Match, b: Match) => {
      if (a.filled !== b.filled) return a.filled > b.filled
      if (modern && Math.abs(a.cost - b.cost) > 1e-9) return a.cost < b.cost
      if (a.relaxed !== b.relaxed) return a.relaxed < b.relaxed
      if (a.adjacent !== b.adjacent) return a.adjacent < b.adjacent
      if (Math.abs(a.cost - b.cost) > 1e-9) return a.cost < b.cost
      for (let i = 0; i < a.picks.length; i++) {
        const ac = a.picks[i], bc = b.picks[i]
        if (!ac || !bc) { if (ac !== bc) return !!ac; continue }
        const diff = compare(ac, bc)
        if (diff) return diff < 0
      }
      return false
    }
    const search = (picks: (Candidate | null)[], used: Set<string>, relaxed: number, adjacent: number, cost: number) => {
      if (picks.length === lanes.length) {
        const match = { picks: [...picks], filled: used.size, relaxed, adjacent, cost }
        if (!best || better(match, best)) best = match
        return
      }
      // A pinned lane is not searched: the captain already chose.
      const pin = forced[picks.length]
      if (pin) {
        picks.push(pin); search(picks, used, relaxed + pin.relaxed, adjacent + pin.adjacent, cost + pin.cost); picks.pop()
        return
      }
      for (const c of candidates[picks.length]) if (!used.has(c.id)) {
        used.add(c.id); picks.push(c); search(picks, used, relaxed + c.relaxed, adjacent + c.adjacent, cost + c.cost); picks.pop(); used.delete(c.id)
      }
      picks.push(null); search(picks, used, relaxed, adjacent, cost); picks.pop()
    }
    // Pinned crew are reserved vessel-wide for the block before the search
    // begins, so no other lane can take them that day.
    search([], new Set(pinnedHere), 0, 0, 0)
    const result = best as Match | null
    if (modern) shares.forEach((pool,i) => {
      // An unfilled lane creates no duty and consequently no debt.
      if (!result?.picks[i]) accrue(projected,pool,-blockWeight)
    })
    for (const d of days) {
      covered.add(d)
      lanes.forEach((lane, i) => {
        const c = result?.picks[i]
        if (c) {
          const a: PlannedAssignment = { lane_id: lane.id, crew_id: c.id, watch_date: d, day_type: isoWeekday(d) >= 6 ? 'weekend' : 'weekday', is_friday: isoWeekday(d) === 5 }
          if (modern) updateLedger({id:lane.id,kind:'dept',department:null,pool:[]}, c.id,d,a.day_type,a.is_friday,projected,input.specialExtra?.(d) ?? 0)
        assignments.push(a)
          stood.add(c.id + ':' + d)
          if (a.is_friday && (!lastFriday[c.id] || d > lastFriday[c.id])) lastFriday[c.id] = d
          for (const w of blockWeeks) weekdayWeeks.add(c.id + ':' + w)
          updateLedger({ id: lane.id, kind: 'dept', department: null, pool: blockPools[i] }, c.id, d, a.day_type, a.is_friday, ledger, input.specialExtra?.(d) ?? 0)
        }
        events.push({ lane_id: lane.id, crew_id: c?.id ?? null, watch_date: d, reason_code: !c ? (blockPools[i].length && blockPools[i].every(id => restBlocked.has(id)) ? 'rest_limit' : 'no_eligible_crew') : blockPins[i] ? 'fixed_watch' : c.relaxedKind ? `constraint_relaxed_${c.relaxedKind}_exclusion` : 'global_fairness_match', detail: { scope: 'vessel', ...(modern ? { weighted_balance: c?.cost ?? null, rest_checked: true } : {}), block_days: days, pool: blockPools[i], pinned: !!blockPins[i], candidates: candidates[i].map(c => ({ crew_id: c.id, cost: c.cost, monday_relaxed: c.relaxedKind === 'monday', friday_relaxed: c.relaxedKind === 'friday', week_relaxed: c.relaxedKind === 'week', back_to_back: !!c.adjacent })), selected_cost: c?.cost ?? null, matched_lanes: result?.filled, relaxed: !!c?.relaxed, back_to_back: !!c?.adjacent } })
      })
    }
  }
  // Days an older generation still covers beyond this window are retained, not
  // re-planned (see canonicalHistory). They are rostered, the crew will stand
  // them, so they belong on the ledger this run publishes — otherwise shrinking
  // a window would quietly erase its tail from everyone's burden. Replayed
  // AFTER planning: they are later than every day planned here, and they must
  // not steer the selection of days that precede them.
  // Selection ran out of date order, so the ledger it leaves behind has
  // `last_watch_date`, `last_weekend_date` and `consecutive_run` in the order
  // days were DECIDED rather than the order they are STOOD. Volume counters are
  // order-free and come out identical either way; these three are not, and they
  // are both displayed and inherited as the next generation's base. Replaying
  // the finished plan chronologically from the incoming ledger settles them.
  // The cost of this is honest and small: during planning the consecutive-run
  // penalty and the recency nudge (W_CONSEC 0.25, RECENCY_NUDGE 0.1 — tie
  // shapers, not rules) see a partly-built week. Determinism is untouched.
  // Days are now DECIDED out of order but must still be RETURNED in date order:
  // callers, snapshots and tests have always been able to read this as a rota.
  assignments.sort((x, y) => cmp(x.watch_date, y.watch_date) || cmp(x.lane_id, y.lane_id))
  opportunities.sort((x, y) => cmp(x.watch_date, y.watch_date) || cmp(x.crew_id, y.crew_id))
  events.sort((x, y) => cmp(x.watch_date, y.watch_date) || cmp(x.lane_id, y.lane_id))
  const planned = replayGlobal(
    Object.fromEntries(Object.entries(input.base).map(([id, e]) => [id, { ...e }])),
    assignments, opportunities, input.specialExtra,
  )
  for (const id of Object.keys(ledger)) if (planned[id]) ledger[id] = planned[id]
  const retainedAssignments = input.retained?.assignments ?? []
  const retainedOpportunities = input.retained?.opportunities ?? []
  const scored = retainedAssignments.length || retainedOpportunities.length
    ? replayGlobal(ledger, retainedAssignments, retainedOpportunities, input.specialExtra)
    : ledger
  // Someone may appear only in the retained tail — a lane they no longer belong
  // to, or a watch stood under a since-retired configuration. They are still
  // carrying it, so they are still scored.
  const scoredParticipants = [...new Set([...participants, ...(modern ? Object.keys(scored) : []), ...retainedAssignments.map(a => a.crew_id), ...retainedOpportunities.map(o => o.crew_id)])].sort(cmp)
  return { start_date: input.startDate, end_date: end, horizon_weeks: horizon, assignments, opportunities, events, ledger: scored, scores: globalScores(scored, scoredParticipants), gaps: events.filter(e => !e.crew_id) }
}
