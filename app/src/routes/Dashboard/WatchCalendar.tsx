// WatchCalendar — the generated schedule (frontend.md §4.5, branding.md §5
// calendar cell). Month calendar; one row per active lane (Solo 1 / Dual 2 /
// Triple 3). Cells show crew initials (mono); hover -> full name +
// position. Friday cells: gold left-border. Weekend cells: distinct (navy) bg —
// the separate-rotation cue. Today / active-week emphasised. Gaps (a scheduled
// date with no assignment) render as an explained empty cell. Reads stored
// assignments only — computes no schedule.
import { specialDayOn } from '../../lib/specialDays'
import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  addDays, addMonths, addWeeks, differenceInCalendarMonths, differenceInCalendarWeeks, eachDayOfInterval, endOfMonth,
  format, isFriday, isToday, isWeekend, parseISO, startOfMonth, startOfWeek,
} from 'date-fns'
import type { EditorTarget } from './AssignmentEditor'
import { ROTA_VIEWS, firstName, savedView, saveView, type RotaView } from './rotaViews'
import { CrewView, ListView } from './RotaViews'
import type { DashboardData } from './useDashboardData'

const fmt = (d: Date) => format(d, 'yyyy-MM-dd')

// B7 — the booked charter (if any) covering this date. "Paused" is distinct from a
// no_eligible_crew gap. Resume = the day after end_date.
function charterFor(data: DashboardData, dateStr: string) {
  return data.charters.find((c) => dateStr >= c.start_date && dateStr <= c.end_date) ?? null
}

function Cell({ data, lane, date, scheduled, byKey, todayISO, compact, dense, onEdit }: { data: DashboardData; lane: DashboardData['lanes'][number]; date: Date; scheduled: Set<string>; byKey: Map<string, DashboardData['assignments'][number]>; todayISO: string; compact?: boolean; dense?: boolean; onEdit?: (target: EditorTarget) => void }) {
  const laneId = lane.id
  const ds = fmt(date)
  const charter = charterFor(data, ds)
  const a = byKey.get(`${laneId}:${ds}`)
  const crew = a ? data.crewById.get(a.crew_id) : undefined
  const manualDate = data.manualDates?.includes(ds)
  const isGap = !charter && !a && !manualDate && scheduled.has(ds) // scheduled date, no assignment -> no_eligible_crew gap
  const friday = isFriday(date)
  // Special days (docs/special-days.md) are shaded like weekends and named on hover.
  const special = specialDayOn(data.specialDays, ds)
  const weekend = isWeekend(date) || !!special
  // Any day a generation covers can be changed by hand (24 Nov 2026) — the
  // server edits whichever version owns it, so correcting who actually stood
  // last week's watch is possible, not just this week's.
  const planned = scheduled.has(ds)
  // A PAST day no generation reaches is still clickable, to record who stood
  // it (docs/history-import.md). Nothing was planned, so there is nothing to
  // amend — it goes through the import path instead of the override's rules.
  // Today and future dates are single-day additions via the override rules.
  const recordable = !planned && ds < todayISO
  const forward = (!planned || manualDate) && ds >= todayISO && !a
  const editable = !!onEdit && !charter

  const base = [
    dense ? 'min-h-5 px-0 py-px text-center sm:px-1' : compact ? 'min-h-[1.5rem] px-0 py-ws-1 text-center sm:px-ws-1' : 'min-h-[2.75rem] px-ws-2 py-ws-2',
    'block w-full border border-ws-line-faint',
    charter ? 'bg-ws-steel-inset' : weekend ? 'bg-ws-navy' : a ? 'bg-ws-steel-2' : 'bg-ws-steel-inset',
    friday && !charter ? 'border-l-2 border-l-ws-gold-dim' : '',
    isToday(date) ? 'border-t-2 border-t-ws-gold' : '',
    a?.is_manual ? 'ring-1 ring-inset ring-ws-gold-dim' : '',
    editable ? 'cursor-pointer transition-colors hover:bg-ws-steel-3' : '',
  ].join(' ')

  const resumes = charter ? format(addDays(parseISO(charter.end_date), 1), 'd MMM') : ''
  const manual = a?.is_manual ? ' · changed by hand' : ''
  const historical = !!data.schedule && ds < data.schedule.start_date
  const specialNote = special ? ` · ${special.name} (special day)` : ''
  const title = (charter ? `${charter.label ? charter.label + ' — ' : ''}Charter · resumes ${resumes}`
    : crew ? `${crew.full_name} · ${crew.position}${manual}${editable ? (historical ? ' — click to correct this past watch' : ' — click to change') : ''}`
    : isGap ? `No eligible crew — gap${editable ? ' — click to fill' : ''}`
    : forward && editable ? 'Add a watch for this day without regenerating'
    : recordable && !!onEdit ? 'No schedule covers this day — click to record who stood it' : '') + (charter ? '' : specialNote)
  const content = (
    <>
      {charter ? (
        <span className={`block truncate font-mono italic text-ws-text-muted ${dense ? 'text-[10px] leading-4' : 'text-ws-xs'}`} aria-label={`paused, charter resumes ${resumes}`}>{compact ? '⏸' : 'Paused'}</span>
      ) : crew ? (
        // Full names (30 Nov 2026 — a captain copied the whole rota into his own
        // calendar because the cells read as "just letters"). They wrap rather
        // than truncate. A phone's month grid has ~50px a day, so there it shows
        // the first name, and tapping the day opens it with the full name.
        <span className={`block font-medium leading-tight text-ws-text ${dense ? 'text-[10px]' : compact ? 'text-ws-xs' : 'text-ws-sm'}`}>
          {compact ? (
            <>
              {/* Never split a name mid-word: on a phone it ends in … instead. */}
              <span className="block overflow-hidden text-clip whitespace-nowrap text-[9px] tracking-tight sm:hidden">{firstName(crew.full_name)}</span>
              <span className="hidden break-words sm:block">{crew.full_name}</span>
            </>
          ) : <span className="break-words">{crew.full_name}</span>}
        </span>
      ) : forward && editable ? (
        <span className="text-ws-gold" aria-hidden>+</span>
      ) : isGap ? (
        <span className="font-mono text-ws-xs text-ws-alert" aria-label="gap, no eligible crew">⚠</span>
      ) : (
        <span className="text-ws-text-faint">·</span>
      )}
    </>
  )

  if (!editable) return <div className={base} title={title}>{content}</div>
  return (
    <button
      type="button"
      className={base}
      title={title}
      aria-label={`${lane.label}, ${format(date, 'EEE d MMM')}: ${crew ? crew.full_name : 'unassigned'} — ${forward ? 'add watch' : 'change'}`}
      onClick={() => onEdit!({ laneId, laneLabel: lane.label, date: ds, ...(forward && !planned ? { forward: true } : {}) })}
    >
      {content}
    </button>
  )
}

export function WatchCalendar({
  data, coverageWarningDismissedAt, onDismissCoverageWarning, dismissingCoverageWarning, onEdit,
}: {
  data: DashboardData
  coverageWarningDismissedAt?: string | null
  onDismissCoverageWarning?: () => void
  dismissingCoverageWarning?: boolean
  onEdit?: (target: EditorTarget) => void
}) {
  // Months for Month / List / By crew, weeks for Week. Switching view keeps the
  // date you were looking at rather than jumping back to today.
  const [offset, setOffset] = useState(0)
  const [view, setViewState] = useState<RotaView>(() => savedView())
  const setView = (next: RotaView) => {
    if (next === view) return
    // A week that straddles two months belongs to the month of its Thursday
    // (as ISO weeks do), so Week -> List of 30 Nov – 6 Dec lands on December.
    const shown = view === 'week'
      ? addDays(startOfWeek(addWeeks(new Date(), offset), { weekStartsOn: 1 }), 3)
      : addMonths(new Date(), offset)
    const now = new Date()
    // Month -> Week lands on this week when this month is on screen, otherwise
    // on the first week of the month you were looking at.
    setOffset(next === 'week'
      ? (view === 'week' ? offset : offset === 0 ? 0 : differenceInCalendarWeeks(startOfMonth(shown), now, { weekStartsOn: 1 }))
      : differenceInCalendarMonths(shown, now))
    setViewState(next); saveView(next)
  }

  // Every date any surviving generation rostered, history included — resolved
  // in useDashboardData under the server's per-date winner rule.
  const byKey = useMemo(
    () => new Map(data.assignments.map((a) => [`${a.lane_id}:${a.watch_date}`, a])),
    [data.assignments],
  )
  const scheduled = useMemo(
    () => new Set(data.scheduledDates.length ? data.scheduledDates : data.assignments.map(a => a.watch_date)),
    [data.assignments, data.scheduledDates],
  )
  const lanes = data.lanes
  // C3 — booked leave on the calendar. (28 Nov 2026, second pass.) A moon on
  // EVERY day someone was away turned a month-long leave into a month of moons
  // that read as "everyone is on leave" and never said who. Leave is now marked
  // once, with the person's name, on the day it starts; hovering it gives the
  // full name and dates. (A summary line above the calendar was tried and
  // removed at the owner's request.)
  const leaveStartsOn = useMemo(() => {
    const range = (a: string, b: string) => {
      const s = parseISO(a), e = parseISO(b)
      const sameYear = s.getFullYear() === e.getFullYear()
      return a === b ? format(s, 'd MMM') : `${format(s, sameYear ? 'd MMM' : 'd MMM yyyy')} – ${format(e, 'd MMM yyyy')}`
    }
    const byDate = new Map<string, { name: string; detail: string }[]>()
    for (const l of data.leave) {
      const full = data.crewById.get(l.crew_member_id)?.full_name ?? 'Crew'
      const entry = { name: full, detail: `${full}, ${range(l.start_date, l.end_date)}` }
      byDate.set(l.start_date, [...(byDate.get(l.start_date) ?? []), entry].sort((x, y) => x.name.localeCompare(y.name)))
    }
    return (date: string) => byDate.get(date) ?? []
  }, [data.leave, data.crewById])

  // The Today control must always show the real current week/month. An expired
  // schedule remains visible only on its own dates via Previous/Next; falling
  // back to its start date made Today misleading.
  const anchor = new Date()

  if (!data.schedule) {
    // A cleared calendar is not an empty one: every watch is still stored, and
    // saying "no schedule yet" would read as data loss (docs/calendar-restore.md).
    return (
      <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
        <p className="ws-eyebrow">— Watch schedule</p>
        {data.calendarCleared ? (
          <>
            <p className="mt-ws-3 text-ws-sm text-ws-text">The calendar is cleared.</p>
            <p className="mt-ws-2 text-ws-sm text-ws-text-muted">
              Nothing was deleted — every generation is still under History, and
              Settings → Account → Calendar puts them all back. Regenerate to start a fresh rota.
            </p>
          </>
        ) : (
          <p className="mt-ws-3 text-ws-sm text-ws-text-muted">No schedule yet — generate one to see the rota.</p>
        )}
      </section>
    )
  }

  // Same day boundary as the generation and import endpoints.
  const today = new Date().toISOString().slice(0, 10)
  // A schedule that has not STARTED is planned, not broken (schedule.md §5.1,
  // frontend.md §4.5), so only an expired one raises a notice.
  const expired = today > data.schedule.end_date
  const range = `${format(parseISO(data.schedule.start_date), 'd MMM yyyy')} – ${format(parseISO(data.schedule.end_date), 'd MMM yyyy')}`
  // Only an EXPIRED schedule raises a notice. A schedule planned ahead used to
  // announce "starts <date> — N days away"; the owner removed it (28 Nov 2026):
  // the calendar already shows the earlier rota up to the start date.
  const coverageNotice = !expired
    || (coverageWarningDismissedAt && data.schedule.generated_at <= coverageWarningDismissedAt)
    ? null
    : `Current schedule covered ${range}. Regenerate to cover today.`

  const unit = view === 'week' ? 'week' : 'month'
  const header = (periodLabel: string) => (
    <div className="flex flex-wrap items-center justify-between gap-ws-3">
      <p className="ws-eyebrow">— Watch schedule</p>
      <div className="flex flex-wrap items-center gap-ws-2">
        <div role="radiogroup" aria-label="View as" className="flex rounded-ws-sm border border-ws-line p-px">
          {ROTA_VIEWS.map((v) => (
            <button
              key={v.value} type="button" role="radio" aria-checked={view === v.value}
              onClick={() => setView(v.value)}
              className={`min-h-[36px] rounded-ws-sm px-ws-3 text-ws-xs font-medium transition-colors ${view === v.value ? 'bg-ws-gold-ghost text-ws-gold' : 'text-ws-text-muted hover:text-ws-text'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-ws-1">
          <button type="button" onClick={() => setOffset((o) => o - 1)} aria-label="Previous" className="flex h-10 w-10 items-center justify-center rounded-ws-sm text-ws-text-muted hover:bg-ws-steel-3 hover:text-ws-text">
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setOffset(0)}
            aria-label={`Return to the current ${unit}`}
            title={`Return to the current ${unit}`}
            className="min-h-[40px] rounded-ws-sm px-ws-3 py-ws-1 font-mono text-ws-sm text-ws-text-muted hover:bg-ws-steel-3 hover:text-ws-text"
          >
            {periodLabel}
          </button>
          <button type="button" onClick={() => setOffset((o) => o + 1)} aria-label="Next" className="flex h-10 w-10 items-center justify-center rounded-ws-sm text-ws-text-muted hover:bg-ws-steel-3 hover:text-ws-text">
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  )

  const lanesLine = <p className="mt-ws-1 text-ws-xs text-ws-text-faint">{lanes.map(l => l.label + (l.departments?.length ? ': ' + l.departments.join(' / ') : '')).join(' · ')}</p>
  const notice = coverageNotice && <CoverageNotice text={coverageNotice} onDismiss={onDismissCoverageWarning} dismissing={dismissingCoverageWarning} />

  if (view === 'week') {
    const weekStart = startOfWeek(addWeeks(anchor, offset), { weekStartsOn: 1 })
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
    const label = `${format(days[0], 'd MMM')} – ${format(days[6], 'd MMM yyyy')}`
    return (
      <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
        {header(label)}
        {lanesLine}
        {notice}
        {/* Seven columns from sm up; on a phone the days stack, so every name has a full line. */}
        <div className="mt-ws-4 grid gap-ws-2 sm:grid-cols-7 sm:gap-ws-1">
          {days.map((d) => (
            <div key={fmt(d)} className={`rounded-ws-sm border border-ws-line-faint ${isToday(d) ? 'shadow-ws-glow-gold' : ''}`}>
              <div className="flex items-center justify-between px-ws-2 pt-ws-1 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">
                <span>{format(d, 'EEE d')}</span>
                {leaveStartsOn(fmt(d)).length > 0 && <span className="normal-case text-ws-seagreen" title={`Leave starts: ${leaveStartsOn(fmt(d)).map(l => l.detail).join('; ')}`}>🌙</span>}
              </div>
              <div className="space-y-px p-ws-1">
                {lanes.map((lane) => (
                  <div key={lane.id}>
                    {lanes.length > 1 && <p className="px-ws-1 text-[10px] uppercase tracking-ws-wide text-ws-text-faint">{lane.label}</p>}
                    <Cell data={data} lane={lane} date={d} scheduled={scheduled} byKey={byKey} todayISO={today} onEdit={onEdit} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <Legend editable={!!onEdit} />
      </section>
    )
  }

  const monthAnchor = addMonths(anchor, offset)
  if (view === 'list' || view === 'crew') {
    const start = fmt(startOfMonth(monthAnchor)), end = fmt(endOfMonth(monthAnchor))
    return (
      <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
        {header(format(monthAnchor, 'MMMM yyyy'))}
        {lanesLine}
        {notice}
        {view === 'list' ? <ListView data={data} start={start} end={end} /> : <CrewView data={data} start={start} end={end} />}
        {onEdit && <p className="mt-ws-3 text-ws-xs text-ws-text-faint">To change a watch, switch to Month or Week and click the day.</p>}
      </section>
    )
  }

  const gridStart = startOfWeek(startOfMonth(monthAnchor), { weekStartsOn: 1 })
  const gridEnd = addDays(startOfWeek(endOfMonth(monthAnchor), { weekStartsOn: 1 }), 6)
  const allDays = eachDayOfInterval({ start: gridStart, end: gridEnd })
  const weeks: Date[][] = []
  for (let i = 0; i < allDays.length; i += 7) weeks.push(allDays.slice(i, i + 7))
  const todayInGrid = allDays.some((d) => isToday(d))
  const denseMonth = lanes.length >= 3

  return (
    <section className={`rounded-ws-md border border-ws-line bg-ws-steel shadow-ws-md ${denseMonth ? 'p-ws-4' : 'p-ws-5'}`}>
      {header(format(monthAnchor, 'MMMM yyyy'))}
      {lanesLine}
      {notice}
      <div className={`grid grid-cols-7 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-text-muted ${denseMonth ? 'mt-ws-3 gap-px' : 'mt-ws-4 gap-ws-1'}`}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-ws-1 text-center">{d}</div>)}
      </div>
      <div className={denseMonth ? 'mt-px space-y-px' : 'mt-ws-1 space-y-ws-1'}>
        {weeks.map((week, wi) => {
          const activeWeek = todayInGrid && week.some((d) => isToday(d))
          return (
            <div key={wi} className={`grid grid-cols-7 rounded-ws-sm ${denseMonth ? 'gap-px' : 'gap-ws-1'} ${activeWeek ? 'shadow-ws-glow-gold' : ''}`}>
              {week.map((d) => {
                const inMonth = d.getMonth() === monthAnchor.getMonth()
                return (
                  <div key={fmt(d)} className={`rounded-ws-sm ${inMonth ? '' : 'opacity-40'}`}>
                    <DayHeader date={d} leaving={leaveStartsOn(fmt(d))} />
                    <div className="space-y-px p-0 sm:p-ws-1">
                      {lanes.map((lane) => <Cell key={lane.id} data={data} lane={lane} date={d} scheduled={scheduled} byKey={byKey} todayISO={today} compact dense={denseMonth} onEdit={onEdit} />)}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      <Legend compact={denseMonth} editable={!!onEdit} />
    </section>
  )
}

function DayHeader({ date, leaving }: { date: Date; leaving: { name: string; detail: string }[] }) {
  const detail = leaving.map((l) => l.detail).join('; ')
  return (
    <div className="flex items-center justify-between gap-ws-1 px-ws-1 pt-ws-1 font-mono text-ws-xs text-ws-text-faint">
      {leaving.length ? (
        <span
          className="min-w-0 truncate text-[10px] text-ws-seagreen"
          title={`Leave starts: ${detail}`}
          aria-label={`${format(date, 'd MMMM')}: leave starts — ${detail}`}
        >
          🌙 {leaving.length === 1
            ? <><span className="sm:hidden">{firstName(leaving[0].name)}</span><span className="hidden sm:inline">{leaving[0].name}</span></>
            : `${leaving.length} away`}
        </span>
      ) : <span />}
      <span className="shrink-0">{format(date, 'd')}</span>
    </div>
  )
}

function CoverageNotice({ text, onDismiss, dismissing }: { text: string; onDismiss?: () => void; dismissing?: boolean }) {
  return (
    <div className="relative mt-ws-3 flex items-start rounded-ws-sm border border-ws-warn bg-ws-steel-2 px-ws-3 py-ws-2 pr-ws-11">
      <p className="text-ws-sm text-ws-text-muted">{text}</p>
      {onDismiss && <button type="button" onClick={onDismiss} disabled={dismissing} aria-label="Dismiss schedule coverage notice" className="absolute right-ws-2 top-ws-2 flex h-8 w-8 items-center justify-center rounded-ws-sm text-ws-text-muted transition-all hover:bg-ws-steel-3 hover:text-ws-text disabled:opacity-50"><X className="h-4 w-4" strokeWidth={1.5} aria-hidden /></button>}
    </div>
  )
}

function Legend({ compact = false, editable = false }: { compact?: boolean; editable?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center text-ws-xs text-ws-text-muted ${compact ? 'mt-ws-3 gap-x-ws-3 gap-y-ws-1' : 'mt-ws-4 gap-ws-4'}`}>
      <span className="flex items-center gap-ws-2"><span className="inline-block h-3 w-3 rounded-ws-sm border-l-2 border-l-ws-gold-dim bg-ws-steel-2" /> Friday (weighted)</span>
      <span className="flex items-center gap-ws-2"><span className="inline-block h-3 w-3 rounded-ws-sm bg-ws-navy" /> Weekend (separate rotation)</span>
      <span className="flex items-center gap-ws-2"><span className="font-mono text-ws-alert">⚠</span> Gap — no eligible crew</span>
      <span className="flex items-center gap-ws-2"><span className="font-mono italic text-ws-text-muted">Paused</span> Charter (rotation resumes after)</span>
      <span className="flex items-center gap-ws-2"><span className="font-mono text-ws-seagreen">🌙</span> Leave starts — hover for who and until when (standing preserved)</span>
      {editable && <span className="flex items-center gap-ws-2"><span className="inline-block h-3 w-3 rounded-ws-sm bg-ws-steel-2 ring-1 ring-inset ring-ws-gold-dim" /> Changed by hand · Select + to add a watch, a name to reassign, or a past day to record it</span>}
    </div>
  )
}
