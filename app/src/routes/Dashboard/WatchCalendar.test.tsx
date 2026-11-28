import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WatchCalendar } from './WatchCalendar'
import type { DashboardData } from './useDashboardData'

// The production case (28 Nov 2026): one crew member on leave 2 Nov – 2 Dec
// put a moon on every day of November, which read as "everyone is on leave".
const crew = [['s', 'Silvio Latkovic'], ['a', 'Alexander Thomas'], ['e', 'Elisa']]
  .map(([id, full_name]) => ({ id, full_name, position: 'Deckhand', department: 'deck' }))
const assignments = Array.from({ length: 30 }, (_, i) => ({
  lane_id: 'l', watch_date: `2026-11-${String(i + 1).padStart(2, '0')}`, crew_id: 'e', is_manual: false, day_type: 'weekday', is_friday: false,
}))
const data = {
  schedule: { id: 'sch', start_date: '2026-11-01', end_date: '2026-11-30', horizon_weeks: 5, generated_at: '2026-10-27' },
  assignments, scheduledDates: assignments.map((a) => a.watch_date), ledger: [], crew,
  lanes: [{ id: 'l', label: 'Lane 1', departments: ['deck'] }],
  crewById: new Map(crew.map((c) => [c.id, c])), charters: [],
  leave: [
    { id: 'l1', crew_member_id: 's', start_date: '2026-11-02', end_date: '2026-12-02' },
    { id: 'l2', crew_member_id: 'a', start_date: '2026-12-15', end_date: '2027-03-15' },
  ],
  settingsUpdatedAt: null, plannedStart: null, calendarCleared: false, hasPriorRota: false,
} as unknown as DashboardData

describe('WatchCalendar leave', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-28T12:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('lists who is away and when, once, instead of a moon on every day', () => {
    render(<WatchCalendar data={data} />)
    const line = screen.getByLabelText('Crew on leave in these weeks')
    expect(line).toHaveTextContent('On leave:')
    expect(line).toHaveTextContent('Silvio.L 2 Nov – 2 Dec')
    // Alexander's leave starts after the weeks on screen (grid ends 6 Dec).
    expect(line).not.toHaveTextContent('Alexander')
    // Only the day the leave starts is marked, and it names the person.
    expect(screen.getAllByLabelText(/leave starts/)).toHaveLength(1)
    expect(screen.getByLabelText('2 November: leave starts — Silvio.L')).toHaveTextContent('🌙 Silvio.L')
  })

  it('shows nothing when nobody is on leave in the weeks shown', () => {
    render(<WatchCalendar data={{ ...data, leave: [] } as DashboardData} />)
    expect(screen.queryByLabelText('Crew on leave in these weeks')).toBeNull()
    expect(screen.queryAllByLabelText(/leave starts/)).toHaveLength(0)
  })
})
