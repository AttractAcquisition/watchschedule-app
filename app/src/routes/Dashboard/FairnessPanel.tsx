// Department-separated presentation of vessel-wide fairness.
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { FairnessExportButtons } from './FairnessExportButtons'
import { GaugeBar } from '../../components/ui/GaugeBar'
import { BAND_BAR, BAND_TEXT, scoreBand } from './fairness'
import type { Crew, DashboardData, Leave, LedgerRow } from './useDashboardData'

import { fairnessGroups } from './fairnessGroups'

export function FairnessPanel({ data, vesselName, onPrint, showHeading = true, showExport = true }: { data: DashboardData; vesselName: string; onPrint: () => void; showHeading?: boolean; showExport?: boolean }) {
  const groups = fairnessGroups(data)
  const ledgerByKey = new Map<string, LedgerRow>(data.ledger.map(r => [r.crew_id, r]))
  // The score compares watches with the days each person was AVAILABLE, so the
  // breakdown does too (29 Nov 2026). Comparing a raw total with the vessel
  // average told a captain that a crew member back from a short stint was below
  // average and "above fair share" in the same breath.
  const rate = vesselRate(data.ledger)
  const leaveByCrew = new Map<string, Leave[]>()
  for (const l of data.leave) leaveByCrew.set(l.crew_member_id, [...(leaveByCrew.get(l.crew_member_id) ?? []), l])

  return (
    <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
      {(showHeading || showExport) && (
        <div className="flex flex-wrap items-start justify-between gap-ws-3">
          {showHeading && <div>
            <p className="ws-eyebrow">— Fairness</p>
            <h2 className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Per-crew balance</h2>
          </div>}
          {showExport && <FairnessExportButtons data={data} vesselName={vesselName} onPrint={onPrint} />}
        </div>
      )}

      {data.ledger.length === 0 && (
        <p className="mt-ws-4 text-ws-sm text-ws-text-muted">Regenerate the schedule to calculate vessel-wide fairness.</p>
      )}

      {data.ledger.length > 0 && <p className="mt-ws-2 text-ws-xs text-ws-text-muted">Compared across all watch crew · includes the projected schedule. Department headings do not change the comparison.</p>}
      {data.ledger.some(r => r.history_estimated) && <p className="mt-ws-2 text-ws-xs text-ws-text-faint">Older availability is estimated; new schedules record it exactly.</p>}
      {groups.map((group, index) => {
        const members = group.members
        return (
          <div
            key={group.id}
            className={index === 0 && !showHeading && !showExport ? 'mt-0' : 'mt-ws-5'}
          >
            <p className="mb-ws-3 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-gold">
              {group.label}
            </p>
            {members.length === 0 ? (
              <p className="text-ws-sm text-ws-text-faint">No eligible crew in this lane.</p>
            ) : (
              <FairnessTable members={members} ledgerByKey={ledgerByKey} rate={rate} leaveByCrew={leaveByCrew} />
            )}
          </div>
        )
      })}
    </section>
  )
}

/** Watches stood per available day, across the whole vessel. */
export function vesselRate(ledger: LedgerRow[]): number {
  let watches = 0, days = 0
  for (const r of ledger) { watches += r.total_watches; days += r.weekday_opportunities + r.weekend_opportunities }
  return days > 0 ? watches / days : 0
}

/** The watches this crew member's available days would earn at the vessel's rate. */
export function fairShare(row: LedgerRow, rate: number): number {
  return (row.weekday_opportunities + row.weekend_opportunities) * rate
}

/** Leave that is running now or still to come — what explains a short count. */
export function leaveNote(leave: Leave[] | undefined, today: string): string | null {
  const next = (leave ?? []).filter(l => l.end_date >= today).sort((a, b) => (a.start_date < b.start_date ? -1 : 1))[0]
  if (!next) return null
  const range = `${format(parseISO(next.start_date), 'd MMM')} – ${format(parseISO(next.end_date), 'd MMM yyyy')}`
  return next.start_date <= today ? `On leave until ${format(parseISO(next.end_date), 'd MMM yyyy')}` : `Leave ${range}`
}

function FairnessTable({ members, ledgerByKey, rate, leaveByCrew }: { members: Crew[]; ledgerByKey: Map<string, LedgerRow>; rate: number; leaveByCrew: Map<string, Leave[]> }) {
  const today = format(new Date(), 'yyyy-MM-dd')
  const [expandedCrewId, setExpandedCrewId] = useState<string | null>(null)
  return (
    <div className="overflow-x-auto rounded-ws-sm border border-ws-line">
      <table className="w-full min-w-[36rem] border-collapse text-ws-sm">
        <thead className="bg-ws-steel-3 text-left font-mono text-ws-xs uppercase tracking-ws-wide text-ws-text-muted">
          <tr>
            <th className="px-ws-3 py-ws-2 font-medium">Crew member</th>
            <th className="px-ws-3 py-ws-2 font-medium">Position</th>
            <th className="w-28 px-ws-3 py-ws-2 text-right font-medium">Score</th>
            <th className="w-44 px-ws-3 py-ws-2 font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {members.map((crew) => {
            const row = ledgerByKey.get(crew.id)
            const score = row?.fairness_score != null ? Math.round(row.fairness_score) : null
            const band = score != null ? scoreBand(score) : null
            const expanded = expandedCrewId === crew.id
            return (
              <FragmentRow key={crew.id} crew={crew} row={row} score={score} band={band} rate={rate} leave={leaveNote(leaveByCrew.get(crew.id), today)} expanded={expanded} onToggle={() => setExpandedCrewId(expanded ? null : crew.id)} />
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function FragmentRow({ crew, row, score, band, rate, leave, expanded, onToggle }: { crew: Crew; row: LedgerRow | undefined; score: number | null; band: ReturnType<typeof scoreBand> | null; rate: number; leave: string | null; expanded: boolean; onToggle: () => void }) {
  const share = row ? fairShare(row, rate) : null
  const diff = row?.weighted ? row.deviation ?? null : row && share != null ? row.total_watches - share : null
  return (
    <>
      <tr className="border-t border-ws-line first:border-t-0">
        <td className="px-ws-3 py-ws-3">
          <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex items-center gap-ws-2 text-left text-ws-text hover:text-ws-gold">
            <ChevronDown className={`h-4 w-4 shrink-0 text-ws-text-muted transition-transform ${expanded ? 'rotate-180' : ''}`} strokeWidth={1.5} aria-hidden />
            <span>
              <span className="font-medium">{crew.full_name}</span>
              {leave && <span className="block text-ws-xs text-ws-text-muted">🌙 {leave}</span>}
            </span>
          </button>
        </td>
        <td className="px-ws-3 py-ws-3 text-ws-text-muted">{crew.position}</td>
        <td className={`px-ws-3 py-ws-3 text-right font-mono font-semibold ${band ? BAND_TEXT[band] : 'text-ws-text-faint'}`}>{score != null ? `${score}%` : '—'}</td>
        <td className="px-ws-3 py-ws-3"><GaugeBar value={score ?? 0} barClass={band ? BAND_BAR[band] : 'bg-ws-steel-3'} /></td>
      </tr>
      {expanded && (
        <tr className="border-t border-ws-line bg-ws-steel-2">
          <td colSpan={4} className="px-ws-5 py-ws-3">
            <p className="mb-ws-3 text-ws-xs text-ws-text-muted">
              Fair share is measured against the days each person was available — leave neither counts for nor against them.
              Fridays and weekends weigh more in the score.
            </p>
            <dl className="grid grid-cols-2 gap-x-ws-6 gap-y-ws-2 sm:grid-cols-5 text-ws-sm">
              {[
                ['Total watches', row?.total_watches ?? 0],
                [row?.weighted ? 'Recorded opportunities' : 'Days available', (row?.weekday_opportunities ?? 0) + (row?.weekend_opportunities ?? 0)],
                ...(row?.weighted ? [] : [['Fair share for those days', share != null ? share.toFixed(1) : '—']]),
                [row?.weighted ? 'Weighted difference (points)' : 'Difference', diff != null ? `${diff > 0 ? '+' : ''}${diff.toFixed(1)}` : '—'],
                ['Vessel comparison', row?.balance === 'over' ? 'Above fair share' : row?.balance === 'under' ? 'Below fair share' : 'Balanced'],
                ['Weekends', row?.weekend_watches ?? 0],
                ['Fridays', row?.friday_watches ?? 0],
                ['Consecutive run', row?.consecutive_run ?? 0],
                ['Last on watch', row?.last_watch_date ?? '—'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-ws-xs text-ws-text-muted">{label}</dt>
                  <dd className="mt-ws-1 font-mono text-ws-text">{String(value)}</dd>
                </div>
              ))}
            </dl>
            {row?.counted && <details className="mt-ws-3 text-ws-xs text-ws-text-muted">
              <summary className="cursor-pointer text-ws-gold">Review availability and imported history</summary>
              <p>Available from {crew.available_from ?? 'unknown'}. Each scheduled date counts once across eligible lanes. Leave, paused days and dates outside the rotation can reduce this total.</p>
              <p>Recorded dates ({row.counted.length}): {row.counted.join(', ') || 'None'}</p>
              <p>Estimated dates: {row.estimatedDates?.join(', ') || 'None identified'}</p>
              <p>Difference between ledger and identifiable dates: {row.weekday_opportunities + row.weekend_opportunities - row.counted.length}. Older imports and opening balances can lack individual dates.</p>
            </details>}
          </td>
        </tr>
      )}
    </>
  )
}
