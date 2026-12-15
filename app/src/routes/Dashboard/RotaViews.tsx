// "View as" — List and By crew (30 Nov 2026, docs/print-and-export.md).
// Read-only arrangements of the month on screen, with full names throughout.
// Changing a watch stays on the Month and Week grids, where the day is the
// thing you click.
import { format, parseISO } from 'date-fns'
import type { DashboardData } from './useDashboardData'
import { crewRows, listRows } from './rotaViews'

const dayLabel = (d: string) => format(parseISO(d), 'EEE d MMM')
const short = (d: string) => format(parseISO(d), 'd MMM')

export function ListView({ data, start, end }: { data: DashboardData; start: string; end: string }) {
  const rows = listRows(data, start, end)
  if (!rows.length) return <p className="mt-ws-4 text-ws-sm text-ws-text-muted">Nothing rostered this month.</p>
  const multi = data.lanes.length > 1
  return (
    <div className="mt-ws-4 overflow-x-auto rounded-ws-sm border border-ws-line">
      <table className="w-full min-w-[20rem] border-collapse text-ws-sm">
        <thead className="bg-ws-steel-3 text-left font-mono text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">
          <tr>
            <th className="px-ws-3 py-ws-2 font-medium">Date</th>
            {data.lanes.map((l) => <th key={l.id} className="px-ws-3 py-ws-2 font-medium">{multi ? l.label : 'On watch'}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const wd = parseISO(r.date).getDay()
            return (
              <tr key={r.date} className={`border-t border-ws-line ${wd === 0 || wd === 6 ? 'bg-ws-navy' : ''}`}>
                <td className={`whitespace-nowrap px-ws-3 py-ws-2 font-mono text-ws-text-muted ${wd === 5 ? 'border-l-2 border-l-ws-gold-dim' : ''}`}>{dayLabel(r.date)}</td>
                {r.charter ? (
                  <td colSpan={data.lanes.length} className="px-ws-3 py-ws-2 italic text-ws-text-muted">
                    Paused{r.charter.label ? ` — ${r.charter.label}` : ''} · resumes {short(r.charter.resumes)}
                  </td>
                ) : r.lanes.map((l) => (
                  <td key={l.laneId} className="px-ws-3 py-ws-2 text-ws-text">
                    {l.name ?? (r.scheduled ? <span className="text-ws-alert">⚠ Gap — no eligible crew</span> : <span className="text-ws-text-faint">—</span>)}
                    {l.name && <details className="text-ws-xs text-ws-text-muted"><summary className="cursor-pointer">Why this watch?</summary>{data.assignments.find(a=>a.lane_id===l.laneId && a.watch_date===r.date)?.reason ?? 'No recorded reason for this watch.'}</details>}
                    {l.manual && <span className="ml-ws-2 text-ws-xs text-ws-text-muted">(changed by hand)</span>}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function CrewView({ data, start, end }: { data: DashboardData; start: string; end: string }) {
  const rows = crewRows(data, start, end)
  const multi = data.lanes.length > 1
  return (
    <ul className="mt-ws-4 grid gap-ws-3 sm:grid-cols-2">
      {rows.map((r) => (
        <li key={r.crewId} className="rounded-ws-sm border border-ws-line bg-ws-steel-2 p-ws-3">
          <div className="flex items-baseline justify-between gap-ws-3">
            <span className="font-medium text-ws-text">{r.name}</span>
            <span className="shrink-0 font-mono text-ws-xs text-ws-text-muted">{r.watches.length} {r.watches.length === 1 ? 'watch' : 'watches'}</span>
          </div>
          {r.position && <p className="text-ws-xs text-ws-text-muted">{r.position}</p>}
          {r.leave.map((l) => (
            <p key={l.start} className="mt-ws-1 text-ws-xs text-ws-seagreen">🌙 Leave {short(l.start)} – {short(l.end)}</p>
          ))}
          {r.watches.length ? (
            <ul className="mt-ws-2 flex flex-wrap gap-ws-1">
              {r.watches.map((w) => {
                const wd = parseISO(w.date).getDay()
                return (
                  <li key={w.date + w.lane} className={`rounded-ws-sm px-ws-2 py-px font-mono text-ws-xs text-ws-text ${wd === 0 || wd === 6 ? 'bg-ws-navy' : 'bg-ws-steel-3'} ${wd === 5 ? 'border-l-2 border-l-ws-gold-dim' : ''}`}>
                    <details><summary className="cursor-pointer">{dayLabel(w.date)}{multi ? ` · ${w.lane}` : ''}</summary>
                      {data.assignments.find(a=>a.crew_id===r.crewId && a.watch_date===w.date)?.reason ?? 'No recorded reason for this watch.'}
                    </details>
                  </li>
                )
              })}
            </ul>
          ) : <p className="mt-ws-2 text-ws-xs text-ws-text-faint">No watches this month.</p>}
        </li>
      ))}
    </ul>
  )
}
