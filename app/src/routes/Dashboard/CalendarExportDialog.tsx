// "Add to calendar…" — Apple Calendar, Outlook and Google Calendar
// (30 Nov 2026, docs/print-and-export.md §3). All three import the same .ics
// file, so this is one export with a line of instructions per app. Each watch
// keeps the same identifier across exports, so importing again after a
// regenerate updates events instead of duplicating them (Apple and Outlook;
// Google mostly). Imported events are a snapshot — the live subscription link
// is the version that keeps itself up to date.
import { useMemo, useState } from 'react'
import { CalendarPlus, Download, X } from 'lucide-react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { DashboardData } from './useDashboardData'
import { defaultPrintMonth, monthBounds, monthsWithRota } from './printPeriod'
import { downloadFile, rotaIcs } from './calendarExport'
import { CalendarSubscribe } from './CalendarSubscribe'
import { useAuth } from '../../auth/AuthGate'

const todayISO = () => new Date().toISOString().slice(0, 10)
const MAX_DAYS = 366
const field = 'mt-ws-2 w-full rounded-ws-sm border border-ws-line-strong bg-ws-navy-deep px-ws-3 py-ws-2 text-ws-sm text-ws-text'
const label = 'block text-ws-xs uppercase tracking-ws-wide text-ws-text-muted'

export const CALENDAR_APPS: { name: string; how: string }[] = [
  { name: 'Apple Calendar', how: 'Open the downloaded file (on iPhone: tap it, then “Add All”).' },
  { name: 'Outlook', how: 'Open the file, or in Outlook on the web: Add calendar → Upload from file.' },
  { name: 'Google Calendar', how: 'On a computer: Settings → Import & export → Import, then choose the file.' },
]

export function CalendarExportDialog({ data, vesselName }: { data: DashboardData; vesselName: string }) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const months = useMemo(() => monthsWithRota(data.scheduledDates, data.assignments), [data.scheduledDates, data.assignments])
  const [mode, setMode] = useState<'month' | 'range'>('month')
  const [month, setMonth] = useState(() => defaultPrintMonth(months, todayISO()))
  const [range, setRange] = useState(() => monthBounds(defaultPrintMonth(months, todayISO())))
  const [crewId, setCrewId] = useState<string>('')
  const [includeCharters, setIncludeCharters] = useState(true)
  const [done, setDone] = useState<string | null>(null)

  const span = mode === 'month' ? monthBounds(month) : range
  const problem = mode === 'range'
    ? (!range.start || !range.end ? 'Set a start and end date.'
      : range.end < range.start ? 'The range ends before it starts.'
      : differenceInCalendarDays(parseISO(range.end), parseISO(range.start)) >= MAX_DAYS ? 'Export at most a year at a time.' : null)
    : null
  const crew = useMemo(() => [...data.crew].filter((c) => c.eligible || data.assignments.some((a) => a.crew_id === c.id)).sort((a, b) => a.full_name.localeCompare(b.full_name)), [data.crew, data.assignments])
  const preview = problem ? null : rotaIcs(data, vesselName, { ...span, crewId: crewId || null, includeCharters })

  function download() {
    if (!preview) return
    downloadFile(preview.filename, preview.ics)
    setDone(`Downloaded ${preview.count} ${preview.count === 1 ? 'watch' : 'watches'}. Now open the file in your calendar app — see below.`)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setDone(null); setOpen(true) }}
        disabled={!months.length}
        title={months.length ? 'Export the rota to Apple Calendar, Outlook or Google Calendar' : 'Nothing rostered to export yet'}
        className="flex min-h-[40px] w-full items-center gap-ws-2 rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm font-medium text-ws-text transition-all hover:border-ws-gold hover:bg-ws-steel-3 disabled:opacity-50"
      >
        <CalendarPlus className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Add to calendar…
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ws-navy-deep/70 p-ws-5" role="dialog" aria-modal="true" aria-labelledby="calendar-export-title">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-ws-lg border border-ws-line bg-ws-steel-2 p-ws-5 shadow-ws-lg">
            <div className="flex items-start justify-between gap-ws-3">
              <div>
                <p className="ws-eyebrow">— Export</p>
                <h3 id="calendar-export-title" className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Add to your calendar</h3>
                <p className="mt-ws-1 text-ws-xs text-ws-text-muted">Apple Calendar, Outlook and Google Calendar all open the same file.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ws-sm text-ws-text-muted hover:bg-ws-steel-3 hover:text-ws-text">
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden />
              </button>
            </div>

            <label htmlFor="export-crew" className={`${label} mt-ws-4`}>Whose watches</label>
            <select id="export-crew" value={crewId} onChange={(e) => setCrewId(e.target.value)} className={field}>
              <option value="">Whole vessel</option>
              {crew.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </select>

            <fieldset className="mt-ws-4">
              <legend className={label}>Period</legend>
              <div className="mt-ws-2 grid grid-cols-2 gap-ws-2">
                {(['month', 'range'] as const).map((m) => (
                  <label key={m} className={`flex cursor-pointer items-center justify-center gap-ws-2 rounded-ws-sm border px-ws-2 py-ws-2 text-ws-xs text-ws-text ${mode === m ? 'border-ws-gold bg-ws-gold-ghost' : 'border-ws-line hover:border-ws-line-strong'}`}>
                    <input type="radio" name="export-span" value={m} checked={mode === m} onChange={() => setMode(m)} className="h-3.5 w-3.5 accent-ws-gold" />
                    {m === 'month' ? 'A month' : 'Date range'}
                  </label>
                ))}
              </div>
            </fieldset>
            {mode === 'month' ? (
              <>
                <label htmlFor="export-month" className={`${label} mt-ws-3`}>Month</label>
                <select id="export-month" value={month} onChange={(e) => setMonth(e.target.value)} className={field}>
                  {months.map((m) => <option key={m} value={m}>{format(parseISO(`${m}-01`), 'MMMM yyyy')}</option>)}
                </select>
              </>
            ) : (
              <div className="mt-ws-3 grid grid-cols-2 gap-ws-3">
                <div>
                  <label htmlFor="export-from" className={label}>From</label>
                  <input id="export-from" type="date" value={range.start} onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))} className={field} />
                </div>
                <div>
                  <label htmlFor="export-to" className={label}>To</label>
                  <input id="export-to" type="date" value={range.end} min={range.start || undefined} onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} className={field} />
                </div>
              </div>
            )}
            {problem && <p role="alert" className="mt-ws-2 text-ws-xs text-ws-alert">{problem}</p>}

            <label className="mt-ws-4 flex items-center gap-ws-2 text-ws-sm text-ws-text">
              <input type="checkbox" checked={includeCharters} onChange={(e) => setIncludeCharters(e.target.checked)} className="h-4 w-4 accent-ws-gold" />
              Include charter pauses
            </label>

            <p className="mt-ws-3 text-ws-xs text-ws-text-faint">
              {preview ? `${preview.count} ${preview.count === 1 ? 'watch' : 'watches'} as all-day events.` : ''}
            </p>

            <ul className="mt-ws-3 space-y-ws-1 rounded-ws-sm border border-ws-line bg-ws-steel p-ws-3 text-ws-xs text-ws-text-muted">
              {CALENDAR_APPS.map((a) => <li key={a.name}><span className="font-medium text-ws-text">{a.name}:</span> {a.how}</li>)}
              <li className="pt-ws-1 text-ws-text-faint">Importing again after a regenerate updates the same events. A downloaded file is a snapshot — subscribe below to follow later changes.</li>
            </ul>

            {done && <p role="status" className="mt-ws-3 text-ws-sm text-ws-ok">{done}</p>}

            <CalendarSubscribe vesselId={profile?.vessel_id ?? undefined} crewId={crewId || null} crewName={crewId ? data.crewById.get(crewId)?.full_name ?? null : null} />

            <div className="mt-ws-5 flex justify-end gap-ws-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-ws-sm border border-ws-line-strong px-ws-4 py-ws-2 text-ws-sm text-ws-text transition-all hover:bg-ws-steel-3">Close</button>
              <button type="button" onClick={download} disabled={!preview || preview.count === 0}
                className="flex items-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold transition-all hover:bg-ws-gold-bright disabled:bg-ws-steel-3 disabled:text-ws-text-faint">
                <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Download .ics
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
