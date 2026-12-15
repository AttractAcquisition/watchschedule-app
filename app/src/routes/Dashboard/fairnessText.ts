import { dateRangeLabel } from './whatsappExport'
import type { DashboardData } from './useDashboardData'
import { fairnessGroups } from './fairnessGroups'
import { fairShare, vesselRate } from './FairnessPanel'
export function formatFairnessText(data: DashboardData, vesselName: string): string {
  const ledger = new Map(data.ledger.map(r => [r.crew_id, r]))
  const rate = vesselRate(data.ledger)
  const range = data.schedule ? dateRangeLabel(data.schedule.start_date, data.schedule.end_date) : ''
  const lines = [`${vesselName} — Vessel-wide fairness${range ? ' | ' + range : ''}`, 'Includes projected watches. All watch crew compared together.']
  if (data.ledger.some(r => r.history_estimated)) lines.push('Historical availability is estimated.')
  for (const group of fairnessGroups(data)) {
    lines.push('', group.label)
    for (const c of group.members) {
      const r = ledger.get(c.id)!
      const score = r.fairness_score == null ? '—' : Math.round(r.fairness_score) + '%'
      const days = r.weekday_opportunities + r.weekend_opportunities
      if (r.weighted) {
        lines.push(`- ${c.full_name}: ${score} (weighted balance ${r.deviation?.toFixed(2) ?? '—'} points, ${r.total_watches} watches, ${days} opportunities, ${r.weekend_watches} weekend days, ${r.friday_watches} Fridays)`)
        continue
      }
      lines.push(`- ${c.full_name}: ${score} (${r.balance ?? 'not rated'} fair share; watches ${r.total_watches} of a fair ${fairShare(r, rate).toFixed(1)} for ${days} available days; wknd ${r.weekend_watches}, Fri ${r.friday_watches})`)
    }
  }
  return lines.join('\n')
}
