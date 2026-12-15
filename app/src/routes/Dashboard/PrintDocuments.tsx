// B3 — Print/PDF documents (Schedule + Fairness). PURE, props-only presentational
// components rendered into the print layer (PrintLayer, portaled to <body>).
// Authored LIGHT and on-brand from the --ws-print-* tokens: white paper, navy
// ink, gold accent — NOT the dark screen UI. Read-only over the data the
// dashboard already holds (assignments / fairness_ledger); recomputes nothing.
import { createContext, useContext } from 'react'
import { defaults, pageOrientation, paperSize, type PrintLayout } from './printLayout'
import { addDays, addMonths, endOfMonth, format, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { dateRangeLabel } from './whatsappExport'
import type { DashboardData, Lane } from './useDashboardData'

import { fairnessGroups } from './fairnessGroups'
import { scheduledDates } from './scheduledDates'
import { periodDates } from './printPeriod'
import { crewRows } from './rotaViews'
import { specialDayOn } from '../../lib/specialDays'
const laneTitle = (l: Lane) => l.label

const Layout = createContext<PrintLayout & { logo?: string }>(defaults)

function PrintHeader({ vesselName, eyebrow, range, month }: {
  vesselName: string; eyebrow: string; range?: string; month?: string; tier?: string
}) {
  const layout = useContext(Layout)
  const title = layout.showTitle ? layout.title || eyebrow : ''
  const caption = [title, layout.showDates && month].filter(Boolean).join(' · ')
  const detail = (month ? layout.showLaneNames : layout.showDates) ? range : undefined
  const hasText = caption || layout.showHeading || detail || layout.note
  if (!hasText && !layout.logo) return null
  return (
    <header className="ws-print-heading mb-ws-5 border-b border-ws-print-line pb-ws-3"
      data-position={layout.logo && layout.logoPosition} data-align={layout.alignment}
      style={{ '--logo-height': layout.logoSize + 'mm' } as React.CSSProperties}>
      {layout.logo && <img src={layout.logo} alt="Vessel logo" />}
      {hasText && <div style={{ textAlign: layout.alignment }}>
        {caption && <p className="font-mono text-ws-xs uppercase tracking-ws-wide text-ws-print-gold">{caption}</p>}
        {layout.showHeading && <h1 className="mt-ws-1 font-display text-ws-xl tracking-ws-tight text-ws-print-ink">{layout.heading || vesselName}</h1>}
        {detail && <p className="mt-ws-1 font-mono text-ws-sm text-ws-print-muted">{detail}</p>}
        {layout.note && <p className="mt-ws-1 text-ws-sm text-ws-print-ink">{layout.note}</p>}
      </div>}
    </header>
  )
}

function PrintFooter() {
  const layout = useContext(Layout)
  return (
    <footer className="mt-ws-5 grid grid-cols-3 items-end border-t border-ws-print-line pt-ws-2 font-mono text-ws-xs text-ws-print-muted">
      <span>{layout.timestamp && <>generated {format(new Date(), 'd MMM yyyy, HH:mm')}</>}</span>
      <span className="text-center leading-tight">
        Made with<strong className="ml-1 font-ui text-ws-print-ink">watchschedule.com</strong>
      </span>
      <span />
    </footer>
  )
}

/** Dates shaded like a weekend: weekends plus the captain's special days (holidays). */
const specialSet = (data: DashboardData) => ({ has: (date: string) => !!specialDayOn(data.specialDays, date) })

export type PrintFormat = 'calendar' | 'list' | 'crew'

type ScheduleProps = {
  logo?: string
  layout?: PrintLayout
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
}

export function SchedulePrintDoc({ layout = defaults, logo, ...props }: ScheduleProps) {
  // Margin boxes keep the credit outside flowing rows on every PDF page.
  // Older engines retain the in-document footer.
  const marginBoxes = typeof window !== 'undefined' && 'CSSMarginRule' in window
  const stamp = layout.timestamp ? `generated ${format(new Date(), 'd MMM yyyy, HH:mm')}` : ''
  const formatKey = props.format ?? 'list'
  const orientation = pageOrientation(layout, formatKey)
  const fit = formatKey === 'calendar' && layout.fitCalendar
  const sheetStyle = {
    '--row-height': layout.rowHeight[formatKey] + 'mm',
    // Match the page margins and allow for print rounding.
    '--grid-page': (paperSize(layout, formatKey).height - 30) + 'mm',
  } as React.CSSProperties
  return (
    <Layout.Provider value={{ ...layout, logo }}>
      <div className="ws-sheet" data-density={layout.density} style={sheetStyle} data-fit={fit} data-shading={layout.shading}>
        <style>{`@media print { @page { size: ${layout.paper} ${orientation}; margin: 9mm 10mm 19mm;
          ${marginBoxes ? `
            @bottom-center { content: "Made with watchschedule.com"; font: 600 9pt sans-serif; }
            @bottom-left { content: "${stamp}"; font: 8pt monospace; }
          ` : ''}
        }
        ${marginBoxes ? '.ws-sheet footer { display: none; }' : ''}
        }`}</style>
        <ScheduleContent {...props} />
        <PrintFooter />
      </div>
    </Layout.Provider>
  )
}

function ScheduleContent({ data, vesselName, tier, period, format: printFormat = 'list' }: ScheduleProps) {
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
  const byKey = new Map(liveAssignments.map((a) => [`${a.lane_id}:${a.watch_date}`, a.crew_id]))
  const who = (laneId: string, date: string) => {
    const id = byKey.get(`${laneId}:${date}`)
    if (id) return crewById.get(id)?.full_name ?? '—'
    return '—'
  }
  const isFri = (d: string) => parseISO(d).getDay() === 5
  const special = specialSet(data)
  const isWknd = (d: string) => { const g = parseISO(d).getDay(); return g === 0 || g === 6 || special.has(d) }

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
      {dates.length > 0 && <PrintLegend />}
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
                        <td className="border border-ws-print-line px-ws-2 py-ws-1 text-ws-print-muted">{r?.fairness_score == null ? '—' : r.weighted && r.deviation != null ? r.deviation.toFixed(2) + ' pts' : r.balance === 'over' ? 'Above' : r.balance === 'under' ? 'Below' : 'Balanced'}</td>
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
  const special = specialSet(data)
  const multi = data.lanes.length > 1
  const months = monthsBetween(period.start, period.end)
  return (
    <>
      {months.map((m, i) => {
        const first = parseISO(`${m}-01`)
        const gridStart = startOfWeek(startOfMonth(first), { weekStartsOn: 1 })
        const gridEnd = addDays(startOfWeek(endOfMonth(first), { weekStartsOn: 1 }), 6)
        const days: string[] = []
        for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(format(d, 'yyyy-MM-dd'))
        return (
          <article key={m} className={`bg-ws-print-bg p-ws-4 font-ui text-ws-print-ink ${i < months.length - 1 ? 'break-after-page' : ''}`}>
            <PrintHeader vesselName={vesselName} eyebrow="Watch schedule" month={format(first, 'MMMM yyyy')} range={multi ? data.lanes.map((l) => l.label).join(' · ') : undefined} tier={tier} />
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
                return (
                  <div key={d} className={`ws-day break-inside-avoid border-b border-r border-ws-print-line px-ws-1 py-ws-1 ${wd === 0 || wd === 6 || special.has(d) ? 'bg-ws-print-weekend' : ''} ${wd === 5 && inSpan ? 'border-l-2 border-l-ws-print-gold' : ''}`}>
                    <div className="flex items-start justify-between gap-ws-1">
                      <span />
                      <span className={`font-mono ${inMonth ? 'text-ws-print-ink' : 'text-ws-print-line'}`}>{format(date, 'd')}</span>
                    </div>
                    {inSpan && (charter ? (
                      <p className="mt-ws-1 italic text-ws-print-muted">Paused{charter.label ? ` — ${charter.label}` : ''}</p>
                    ) : data.lanes.map((l) => {
                      const a = byKey.get(`${l.id}:${d}`)
                      const name = a ? data.crewById.get(a.crew_id)?.full_name ?? '—' : ''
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
            <PrintLegend />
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
  const special = specialSet(data)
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
            {r.watches.length ? (
              <ul className="mt-ws-2 space-y-px text-ws-sm">
                {r.watches.map((w) => {
                  const wd = parseISO(w.date).getDay()
                  return (
                    <li key={w.date + w.lane} className={`flex justify-between px-ws-1 ${wd === 0 || wd === 6 || special.has(w.date) ? 'bg-ws-print-weekend' : ''} ${wd === 5 ? 'border-l-2 border-l-ws-print-gold font-semibold' : ''}`}>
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
    </article>
  )
}

function PrintLegend() {
  const layout = useContext(Layout)
  if (!layout.legend) return null
  return (
    <div className="mt-ws-3 flex flex-wrap gap-ws-4 font-mono text-ws-xs text-ws-print-muted">
      <span><span className="font-semibold text-ws-print-gold">|</span> Friday (weighted)</span>
      {layout.shading && <span><span className="inline-block h-3 w-3 border border-ws-print-line bg-ws-print-weekend align-middle" /> Weekend / special day</span>}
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
