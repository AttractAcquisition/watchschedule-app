// The canonical rota on screen, as an iCalendar file (docs/print-and-export.md §3).
// Reads the assignments useDashboardData resolved — the same days the calendar,
// the List view and the print-outs show. Re-derives nothing.
import { buildIcs, type IcsWatch } from '../../lib/icalendar'
import type { DashboardData } from './useDashboardData'

export interface ExportRequest {
  start: string
  end: string
  /** null = the whole vessel; otherwise one crew member's own watches. */
  crewId: string | null
  includeCharters: boolean
}

export function rotaIcs(data: DashboardData, vesselName: string, req: ExportRequest, now?: Date): { ics: string; count: number; filename: string } {
  const paused = (d: string) => data.charters.some((c) => c.start_date <= d && d <= c.end_date)
  const laneLabel = new Map(data.lanes.map((l) => [l.id, l.label]))
  const watches: IcsWatch[] = data.assignments
    .filter((a) => a.watch_date >= req.start && a.watch_date <= req.end && !paused(a.watch_date))
    .filter((a) => !req.crewId || a.crew_id === req.crewId)
    .map((a) => ({
      date: a.watch_date,
      laneId: a.lane_id,
      laneLabel: laneLabel.get(a.lane_id) ?? 'Watch',
      crewId: a.crew_id,
      crewName: data.crewById.get(a.crew_id)?.full_name ?? 'Crew',
    }))
  const person = req.crewId ? data.crewById.get(req.crewId)?.full_name ?? 'Crew' : null
  const pauses = req.includeCharters
    ? data.charters.filter((c) => c.start_date <= req.end && c.end_date >= req.start).map((c) => ({ start: c.start_date, end: c.end_date, label: c.label }))
    : []
  const ics = buildIcs({
    vesselName,
    scope: req.crewId ? `crew-${req.crewId}` : 'vessel',
    calendarName: person ? `${person} — watches (${vesselName})` : `${vesselName} — watch schedule`,
    watches, pauses,
    personal: !!req.crewId,
    multiLane: data.lanes.length > 1,
    now,
  })
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rota'
  const filename = `${slug(vesselName)}${person ? '-' + slug(person) : ''}-watches-${req.start}-to-${req.end}.ics`
  return { ics, count: watches.length, filename }
}

/** Hand the browser a file to save (or, on iOS, to "Add All" to Calendar). */
export function downloadFile(filename: string, content: string, type = 'text/calendar;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
