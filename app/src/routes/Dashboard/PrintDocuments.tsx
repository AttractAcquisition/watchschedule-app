// B3 — Print/PDF documents (Schedule + Fairness). PURE, props-only presentational
// components rendered into the print layer (PrintLayer, portaled to <body>).
// Authored LIGHT and on-brand from the --ws-print-* tokens: white paper, navy
// ink, gold accent — NOT the dark screen UI. Read-only over the data the
// dashboard already holds (assignments / fairness_ledger); recomputes nothing.
import { addDays, addMonths, endOfMonth, format, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { dateRangeLabel } from './whatsappExport'
import type { DashboardData, Lane } from './useDashboardData'

import { fairnessGroups } from './fairnessGroups'
import { scheduledDates } from './scheduledDates'
import { periodDates } from './printPeriod'
import { crewRows } from './rotaViews'
const laneTitle = (l: Lane) => l.label

function PrintHeader({ vesselName, eyebrow, range, tier }: { vesselName: string; eyebrow: string; range?: string; tier?: string }) {
  return (
    <header className="mb-ws-5 flex items-end justify-between border-b border-ws-print-line pb-ws-3">
      <div>
        <p className="font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-gold">{eyebrow}</p>
        <h1 className="mt-ws-1 font-display text-ws-xl tracking-ws-tight text-ws-print-ink">{vesselName}</h1>
        {range && <p className="mt-ws-1 font-mono text-ws-sm text-ws-print-muted">{range}</p>}
      </div>
      <div className="flex flex-col items-end gap-ws-2">
        {/* Subtle Watch Schedule branding (30 Nov 2026, owner decision 2): a
            small muted mark — the sheet is the vessel's rota, not an advert. */}
        <span className="flex items-center gap-ws-1 font-mono text-ws-xs text-ws-print-muted" aria-label="Watch Schedule">
          <img src={BRAND_ICON} alt="" className="h-3.5 w-3.5 opacity-70" />
          Watch Schedule
        </span>
        {tier && (
          <span className="rounded-ws-full border border-ws-print-gold px-ws-3 py-ws-1 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-gold">
            {tier} watch
          </span>
        )}
      </div>
    </header>
  )
}

const BRAND_ICON = `${import.meta.env.BASE_URL}watch-schedule-icon.png`

function PrintFooter() {
  return (
    <p className="mt-ws-5 flex items-center gap-ws-1 border-t border-ws-print-line pt-ws-2 font-mono text-ws-xs text-ws-print-muted">
      <img src={BRAND_ICON} alt="" className="h-3 w-3 opacity-60" />
      Made with Watch Schedule · watchschedule.com · generated {format(new Date(), 'd MMM yyyy, HH:mm')}
    </p>
  )
}

export type PrintFormat = 'calendar' | 'list' | 'crew'

export function SchedulePrintDoc({ data, vesselName, tier, period, format: printFormat = 'list' }: {
  data: DashboardData
  vesselName: string
  tier?: string
  /**
   * The span to print. Omitted, it prints the current schedule, as before.
   * Given, it prints that period from the canonical rota the calendar shows —
   * which is how any month becomes printable, not only the one just generated.
   */
  period?: { start: string; end: string }
  /** Calendar (a month grid per page, landscape), List (a row per day) or By crew. */
  format?: PrintFormat
}) {
  if (printFormat === 'calendar' && period) return <CalendarPrintDoc data={data} vesselName={vesselName} tier={tier} period={period} />
  if (printFormat === 'crew' && period) return <CrewPrintDoc data={data} vesselName={vesselName} tier={tier} period={period} />
  const { schedule, assignments, lanes, crewById, charters } = data
  const span = period ?? (schedule ? { start: schedule.start_date, end: schedule.end_date } : null)
  const range = span ? dateRangeLabel(span.start, span.end) : undefined
  const isPaused = (date: string) => charters.some((c) => date >= c.start_date && date <= c.end_date)
  const liveAssignments = assignments.filter((a) => !isPaused(a.watch_date))
  const dates = period
    ? periodDates(data.scheduledDates, assignments, period.start, period.end).filter((d) => !isPaused(d))
    : scheduledDates(data)
  const scheduled = new Set(dates)
  const byKey = new Map(liveAssignments.map((a) => [`${a.lane_id}:${a.watch_date}`, a.crew_id]))
  const who = (laneId: string, date: string) => {
    const id = byKey.get(`${laneId}:${date}`)
    if (id) return crewById.get(id)?.full_name ?? '—'
    return scheduled.has(date) ? '⚠ gap' : '—'
  }
  const isFri = (d: string) => parseISO(d).getDay() === 5
  const isWknd = (d: string) => { const g = parseISO(d).getDay(); return g === 0 || g === 6 }

  return (
    <article className="min-h-screen bg-ws-print-bg p-ws-6 font-ui text-ws-print-ink">
      <PrintHeader vesselName={vesselName} eyebrow="Watch schedule" range={range} tier={tier} />
      {dates.length === 0 && (
        <p className="text-ws-sm text-ws-print-muted">No watches were rostered in this period.</p>
      )}
      {dates.length > 0 && <table className="w-full border-collapse text-ws-sm">
        <thead>
          <tr>
            <th className="border border-ws-print-line bg-ws-print-weekend px-ws-2 py-ws-1 text-left font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-muted">Date</th>
            {lanes.map((l) => (
              <th key={l.id} className="border border-ws-print-line bg-ws-print-weekend px-ws-2 py-ws-1 text-left font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-ink">{laneTitle(l)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dates.map((d) => (
            <tr key={d} className={isWknd(d) ? 'bg-ws-print-weekend' : ''}>
              <td className={`border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-xs ${isFri(d) ? 'border-l-2 border-l-ws-print-gold font-semibold text-ws-print-ink' : 'text-ws-print-muted'}`}>
                {format(parseISO(d), 'EEE d MMM')}
              </td>
              {lanes.map((l) => (
                <td key={l.id} className="border border-ws-print-line px-ws-2 py-ws-1 text-ws-print-ink">{who(l.id, d)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>}
      {dates.length > 0 && <div className="mt-ws-3 flex flex-wrap gap-ws-4 font-mono text-ws-xs text-ws-print-muted">
        <span><span className="font-semibold text-ws-print-gold">|</span> Friday (weighted)</span>
        <span><span className="inline-block h-3 w-3 border border-ws-print-line bg-ws-print-weekend align-middle" /> Weekend (separate rotation)</span>
        <span>⚠ gap — no eligible crew</span>
      </div>}
      <PrintFooter />
    </article>
  )
}

export function FairnessPrintDoc({ data, vesselName, tier }: { data: DashboardData; vesselName: string; tier?: string }) {
  const { schedule, ledger } = data
  const range = schedule ? dateRangeLabel(schedule.start_date, schedule.end_date) : undefined
  const ledgerByKey = new Map(ledger.map((r) => [r.crew_id, r]))
  const groups = fairnessGroups(data)
  const cols = ['Crew', 'Position', 'Score', 'Share', 'Total', 'Wknd', 'Fri', 'Consec', 'Last on watch']

  return (
    <article className="min-h-screen bg-ws-print-bg p-ws-6 font-ui text-ws-print-ink">
      <PrintHeader vesselName={vesselName} eyebrow="Vessel-wide fairness — includes projected watches" range={range} tier={tier} />
      {ledger.some(r => r.history_estimated) && <p className="mb-ws-3 text-ws-xs text-ws-print-muted">Older availability is estimated. Department groups are presentation only.</p>}
      {groups.map((group) => {
        const members = group.members
        return (
          <section key={group.id} className="mb-ws-5">
            {<p className="mb-ws-2 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-gold">{group.label}</p>}
            {members.length === 0 ? (
              <p className="text-ws-sm text-ws-print-muted">No eligible crew in this lane.</p>
            ) : (
              <table className="w-full border-collapse text-ws-sm">
                <thead>
                  <tr>
                    {cols.map((c) => (
                      <th key={c} className="border border-ws-print-line bg-ws-print-weekend px-ws-2 py-ws-1 text-left font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-muted">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {members.map((c) => {
                    const r = ledgerByKey.get(c.id)
                    const score = r?.fairness_score != null ? `${Math.round(r.fairness_score)}%` : '—'
                    return (
                      <tr key={c.id}>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 text-ws-print-ink">{c.full_name}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 text-ws-print-muted">{c.position}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono font-semibold text-ws-print-gold">{score}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 text-ws-print-muted">{r?.fairness_score == null ? '—' : r.balance === 'over' ? 'Above' : r.balance === 'under' ? 'Below' : 'Balanced'}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-print-ink">{r?.total_watches ?? 0}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-print-ink">{r?.weekend_watches ?? 0}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-print-ink">{r?.friday_watches ?? 0}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-print-ink">{r?.consecutive_run ?? 0}</td>
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 font-mono text-ws-print-muted">{r?.last_watch_date ?? '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>
        )
      })}
      <PrintFooter />
    </article>
  )
}

// ---------------------------------------------------------------------------
// Calendar format (30 Nov 2026, docs/print-and-export.md §2). A month grid per
// page, landscape, full names — what a captain pins on the crew mess wall.
// The same canonical rota the screen shows; days outside the chosen span are
// left blank rather than filled from a neighbouring month.
function CalendarPrintDoc({ data, vesselName, tier, period }: { data: DashboardData; vesselName: string; tier?: string; period: { start: string; end: string } }) {
  const byKey = new Map(data.assignments.map((a) => [`${a.lane_id}:${a.watch_date}`, a]))
  const scheduled = new Set(data.scheduledDates.length ? data.scheduledDates : data.assignments.map((a) => a.watch_date))
  const multi = data.lanes.length > 1
  const months = monthsBetween(period.start, period.end)
  const leaveStarts = new Map<string, string[]>()
  for (const l of data.leave) {
    const name = data.crewById.get(l.crew_member_id)?.full_name
    if (name) leaveStarts.set(l.start_date, [...(leaveStarts.get(l.start_date) ?? []), name])
  }
  return (
    <>
      {/* A month grid needs the width: landscape for this print only. */}
      <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } }'}</style>
      {months.map((m, i) => {
        const first = parseISO(`${m}-01`)
        const gridStart = startOfWeek(startOfMonth(first), { weekStartsOn: 1 })
        const gridEnd = addDays(startOfWeek(endOfMonth(first), { weekStartsOn: 1 }), 6)
        const days: string[] = []
        for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(format(d, 'yyyy-MM-dd'))
        return (
          <article key={m} className={`bg-ws-print-bg p-ws-4 font-ui text-ws-print-ink ${i < months.length - 1 ? 'break-after-page' : ''}`}>
            <PrintHeader vesselName={vesselName} eyebrow={`Watch schedule · ${format(first, 'MMMM yyyy')}`} range={multi ? data.lanes.map((l) => l.label).join(' · ') : undefined} tier={tier} />
            <div className="grid grid-cols-7 border-l border-t border-ws-print-line text-ws-xs">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="border-b border-r border-ws-print-line bg-ws-print-weekend px-ws-2 py-ws-1 font-mono uppercase tracking-ws-wide text-ws-print-muted">{d}</div>
              ))}
              {days.map((d) => {
                const date = parseISO(d)
                const inMonth = date.getMonth() === first.getMonth()
                const inSpan = inMonth && d >= period.start && d <= period.end
                const wd = date.getDay()
                const charter = data.charters.find((c) => c.start_date <= d && d <= c.end_date)
                const leaving = leaveStarts.get(d) ?? []
                return (
                  <div key={d} className={`min-h-[22mm] break-inside-avoid border-b border-r border-ws-print-line px-ws-1 py-ws-1 ${wd === 0 || wd === 6 ? 'bg-ws-print-weekend' : ''} ${wd === 5 && inSpan ? 'border-l-2 border-l-ws-print-gold' : ''}`}>
                    <div className="flex items-start justify-between gap-ws-1">
                      <span className="truncate text-[9px] text-ws-print-gold">{inSpan && leaving.length ? `🌙 ${leaving.join(', ')}` : ''}</span>
                      <span className={`font-mono ${inMonth ? 'text-ws-print-ink' : 'text-ws-print-line'}`}>{format(date, 'd')}</span>
                    </div>
                    {inSpan && (charter ? (
                      <p className="mt-ws-1 italic text-ws-print-muted">Paused{charter.label ? ` — ${charter.label}` : ''}</p>
                    ) : data.lanes.map((l) => {
                      const a = byKey.get(`${l.id}:${d}`)
                      const name = a ? data.crewById.get(a.crew_id)?.full_name ?? '—' : scheduled.has(d) ? '⚠ gap' : ''
                      return name ? (
                        <p key={l.id} className="mt-px leading-tight text-ws-print-ink">
                          {multi && <span className="mr-1 font-mono text-[9px] text-ws-print-muted">{laneShort(l.label)}</span>}
                          {name}
                        </p>
                      ) : null
                    }))}
                  </div>
                )
              })}
            </div>
            <PrintLegend leave />
            <PrintFooter />
          </article>
        )
      })}
    </>
  )
}

// By crew: one block per person, never split across a page — hand each crew
// member their own watches.
function CrewPrintDoc({ data, vesselName, tier, period }: { data: DashboardData; vesselName: string; tier?: string; period: { start: string; end: string } }) {
  const rows = crewRows(data, period.start, period.end)
  const multi = data.lanes.length > 1
  return (
    <article className="min-h-screen bg-ws-print-bg p-ws-6 font-ui text-ws-print-ink">
      <PrintHeader vesselName={vesselName} eyebrow="Watch schedule · by crew member" range={dateRangeLabel(period.start, period.end)} tier={tier} />
      <div className="grid grid-cols-2 gap-ws-3">
        {rows.map((r) => (
          <section key={r.crewId} className="break-inside-avoid border border-ws-print-line p-ws-3">
            <div className="flex items-baseline justify-between gap-ws-2">
              <h2 className="font-display text-ws-base font-semibold">{r.name}</h2>
              <span className="font-mono text-ws-xs text-ws-print-muted">{r.watches.length} {r.watches.length === 1 ? 'watch' : 'watches'}</span>
            </div>
            {r.position && <p className="text-ws-xs text-ws-print-muted">{r.position}</p>}
            {r.leave.map((l) => <p key={l.start} className="mt-ws-1 text-ws-xs text-ws-print-gold">🌙 Leave {format(parseISO(l.start), 'd MMM')} – {format(parseISO(l.end), 'd MMM yyyy')}</p>)}
            {r.watches.length ? (
              <ul className="mt-ws-2 space-y-px text-ws-sm">
                {r.watches.map((w) => {
                  const wd = parseISO(w.date).getDay()
                  return (
                    <li key={w.date + w.lane} className={`flex justify-between px-ws-1 ${wd === 0 || wd === 6 ? 'bg-ws-print-weekend' : ''} ${wd === 5 ? 'border-l-2 border-l-ws-print-gold font-semibold' : ''}`}>
                      <span className="font-mono">{format(parseISO(w.date), 'EEE d MMM')}</span>
                      {multi && <span className="text-ws-print-muted">{w.lane}</span>}
                    </li>
                  )
                })}
              </ul>
            ) : <p className="mt-ws-2 text-ws-xs text-ws-print-muted">No watches in this period.</p>}
          </section>
        ))}
      </div>
      <PrintLegend />
      <PrintFooter />
    </article>
  )
}

function PrintLegend({ leave = false }: { leave?: boolean }) {
  return (
    <div className="mt-ws-3 flex flex-wrap gap-ws-4 font-mono text-ws-xs text-ws-print-muted">
      <span><span className="font-semibold text-ws-print-gold">|</span> Friday (weighted)</span>
      <span><span className="inline-block h-3 w-3 border border-ws-print-line bg-ws-print-weekend align-middle" /> Weekend (separate rotation)</span>
      {leave && <span>🌙 leave starts</span>}
      <span>⚠ gap — no eligible crew</span>
    </div>
  )
}

/** "Lane 1" -> "L1"; any other label keeps its first word. */
const laneShort = (label: string) => /^lane\s*(\d+)$/i.test(label) ? `L${label.replace(/\D/g, '')}` : label.split(/\s+/)[0]

export function monthsBetween(start: string, end: string): string[] {
  const out: string[] = []
  for (let m = start.slice(0, 7); m <= end.slice(0, 7); m = format(addMonths(parseISO(`${m}-01`), 1), 'yyyy-MM')) out.push(m)
  return out
}
