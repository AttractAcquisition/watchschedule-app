// Choose which month to print (docs/print-any-month.md).
//
// Printing was locked to the current schedule's own range, so the only month
// you could put on paper was the one just generated. Any month the calendar can
// show is now printable, from the same canonical rota.
//
// There is one action, not two. "Download PDF" and "Print" both called
// window.print() and so did exactly the same thing — the browser's dialog is
// where printer-or-PDF is chosen, and a web page cannot bypass it or pick for
// you. Two buttons for one capability only made it look broken.
import { useMemo, useState } from 'react'
import { Printer, X } from 'lucide-react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { DashboardData } from './useDashboardData'
import { defaultPrintMonth, monthBounds, monthsWithRota, periodDates } from './printPeriod'
import type { PrintFormat } from './PrintDocuments'

// 30 Nov 2026 (docs/print-and-export.md §2): the format is chosen here too —
// "How do I print as a calendar and not a list?" Calendar is the default.
export const PRINT_FORMATS: { value: PrintFormat; label: string; hint: string }[] = [
  { value: 'calendar', label: 'Calendar', hint: 'A monthly grid with full names' },
  { value: 'list', label: 'List', hint: 'One row per day' },
  { value: 'crew', label: 'By crew', hint: 'Each crew member\'s own watches' },
]
const MAX_RANGE_DAYS = 92

const todayISO = () => new Date().toISOString().slice(0, 10)
const monthLabel = (m: string) => format(parseISO(`${m}-01`), 'MMMM yyyy')

export function PrintScheduleDialog({ data, onPrint, loadingLogo, defaultFormat = 'calendar' }: {
  loadingLogo?: boolean
  defaultFormat?: PrintFormat
  data: DashboardData
  onPrint: (request: { start: string; end: string; format: PrintFormat }) => void
}) {
  const [open, setOpen] = useState(false)
  const months = useMemo(
    () => monthsWithRota(data.scheduledDates, data.assignments),
    [data.scheduledDates, data.assignments],
  )
  const [month, setMonth] = useState(() => defaultPrintMonth(months, todayISO()))
  const [printFormat, setPrintFormat] = useState<PrintFormat>(defaultFormat)
  const [spanMode, setSpanMode] = useState<'month' | 'range'>('month')
  const [range, setRange] = useState(() => monthBounds(defaultPrintMonth(months, todayISO())))

  const bounds = spanMode === 'month' ? monthBounds(month) : range
  const rangeProblem = spanMode === 'range'
    ? (!range.start || !range.end ? 'Set a start and end date.'
      : range.end < range.start ? 'The range ends before it starts.'
      : differenceInCalendarDays(parseISO(range.end), parseISO(range.start)) >= MAX_RANGE_DAYS ? 'Print at most three months at a time.' : null)
    : null
  const dayCount = rangeProblem ? 0 : periodDates(data.scheduledDates, data.assignments, bounds.start, bounds.end).length

  function start() {
    setOpen(false)
    onPrint({ ...bounds, format: printFormat })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setMonth(defaultPrintMonth(months, todayISO())); setPrintFormat(defaultFormat); setOpen(true) }}
        disabled={!months.length || loadingLogo}
        title={months.length ? 'Choose a month, then print or save as PDF' : 'Nothing rostered to print yet'}
        className="flex min-h-[40px] w-full items-center gap-ws-2 rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm font-medium text-ws-text transition-all hover:border-ws-gold hover:bg-ws-steel-3 disabled:opacity-50"
      >
        <Printer className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Print or save as PDF…
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ws-navy-deep/70 p-ws-5" role="dialog" aria-modal="true" aria-labelledby="print-month-title">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-ws-lg border border-ws-line bg-ws-steel-2 p-ws-5 shadow-ws-lg">
            <div className="flex items-start justify-between gap-ws-3">
              <div>
                <p className="ws-eyebrow">— Print</p>
                <h3 id="print-month-title" className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">What to print</h3>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ws-sm text-ws-text-muted hover:bg-ws-steel-3 hover:text-ws-text">
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden />
              </button>
            </div>

            <fieldset className="mt-ws-4">
              <legend className="text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">Format</legend>
              <div className="mt-ws-2 grid grid-cols-3 gap-ws-2">
                {PRINT_FORMATS.map((f) => (
                  <label key={f.value} title={f.hint} className={`flex cursor-pointer items-center justify-center gap-ws-2 rounded-ws-sm border px-ws-2 py-ws-2 text-ws-xs text-ws-text ${printFormat === f.value ? 'border-ws-gold bg-ws-gold-ghost' : 'border-ws-line hover:border-ws-line-strong'}`}>
                    <input type="radio" name="print-format" value={f.value} checked={printFormat === f.value} onChange={() => setPrintFormat(f.value)} className="h-3.5 w-3.5 accent-ws-gold" />
                    {f.label}
                  </label>
                ))}
              </div>
              <p className="mt-ws-1 text-ws-xs text-ws-text-faint">{PRINT_FORMATS.find((f) => f.value === printFormat)!.hint}.</p>
            </fieldset>

            <fieldset className="mt-ws-4">
              <legend className="text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">Period</legend>
              <div className="mt-ws-2 grid grid-cols-2 gap-ws-2">
                {(['month', 'range'] as const).map((m) => (
                  <label key={m} className={`flex cursor-pointer items-center justify-center gap-ws-2 rounded-ws-sm border px-ws-2 py-ws-2 text-ws-xs text-ws-text ${spanMode === m ? 'border-ws-gold bg-ws-gold-ghost' : 'border-ws-line hover:border-ws-line-strong'}`}>
                    <input type="radio" name="print-span" value={m} checked={spanMode === m} onChange={() => setSpanMode(m)} className="h-3.5 w-3.5 accent-ws-gold" />
                    {m === 'month' ? 'A month' : 'Date range'}
                  </label>
                ))}
              </div>
            </fieldset>

            {spanMode === 'month' ? (
              <>
                <label htmlFor="print-month" className="mt-ws-3 block text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">Month</label>
                <select
                  id="print-month" value={month} onChange={(e) => setMonth(e.target.value)}
                  className="mt-ws-2 w-full rounded-ws-sm border border-ws-line-strong bg-ws-navy-deep px-ws-3 py-ws-2 text-ws-sm text-ws-text"
                >
                  {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </>
            ) : (
              <div className="mt-ws-3 grid grid-cols-2 gap-ws-3">
                <div>
                  <label htmlFor="print-from" className="block text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">From</label>
                  <input id="print-from" type="date" value={range.start} onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))} className="mt-ws-2 w-full rounded-ws-sm border border-ws-line-strong bg-ws-navy-deep px-ws-3 py-ws-2 text-ws-sm text-ws-text" />
                </div>
                <div>
                  <label htmlFor="print-to" className="block text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">To</label>
                  <input id="print-to" type="date" value={range.end} min={range.start || undefined} onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} className="mt-ws-2 w-full rounded-ws-sm border border-ws-line-strong bg-ws-navy-deep px-ws-3 py-ws-2 text-ws-sm text-ws-text" />
                </div>
              </div>
            )}
            {rangeProblem && <p role="alert" className="mt-ws-2 text-ws-xs text-ws-alert">{rangeProblem}</p>}

            <p className="mt-ws-2 text-ws-xs text-ws-text-faint">
              {dayCount > 0
                ? `${dayCount} ${dayCount === 1 ? 'day' : 'days'} rostered — exactly what the calendar shows.`
                : 'Nothing was rostered in that period.'}
            </p>
            <p className="mt-ws-3 text-ws-xs text-ws-text-muted">
              Your browser opens its own print dialog next. Choose a printer there, or “Save as PDF”.
            </p>

            <div className="mt-ws-5 flex justify-end gap-ws-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm text-ws-text transition-all hover:bg-ws-steel-3">Cancel</button>
              <button type="button" onClick={start} disabled={!dayCount}
                className="flex items-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold transition-all hover:bg-ws-gold-bright disabled:bg-ws-steel-3 disabled:text-ws-text-faint">
                <Printer className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
