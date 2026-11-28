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
  settingsUpdatedAt: null, plannedStart: null, calendarCleared: false,
} as unknown as DashboardData

describe('WatchCalendar leave', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-28T12:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('marks leave once, on the day it starts, with who and until when', () => {
    render(<WatchCalendar data={data} />)
    // No summary line above the calendar (removed 28 Nov 2026).
    expect(screen.queryByLabelText('Crew on leave in these weeks')).toBeNull()
    expect(screen.queryByText(/On leave:/)).toBeNull()
    // Only the day the leave starts is marked; hover/aria give name and dates.
    expect(screen.getAllByLabelText(/leave starts/)).toHaveLength(1)
    const marker = screen.getByLabelText('2 November: leave starts — Silvio Latkovic, 2 Nov – 2 Dec 2026')
    expect(marker).toHaveTextContent('🌙 Silvio.L')
    expect(marker).toHaveAttribute('title', 'Leave starts: Silvio Latkovic, 2 Nov – 2 Dec 2026')
  })

  it('shows nothing when nobody is on leave in the weeks shown', () => {
    render(<WatchCalendar data={{ ...data, leave: [] } as DashboardData} />)
    expect(screen.queryAllByLabelText(/leave starts/)).toHaveLength(0)
  })
})

describe('WatchCalendar coverage notice', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-28T12:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('says nothing about a schedule planned ahead (the "starts in N days" banner was removed)', () => {
    render(<WatchCalendar data={{ ...data, schedule: { ...data.schedule!, start_date: '2026-12-01', end_date: '2026-12-31' } }} />)
    expect(screen.queryByText(/days away|starts 1 Dec/i)).toBeNull()
  })

  it('still tells the captain when the schedule has run out', () => {
    render(<WatchCalendar data={{ ...data, schedule: { ...data.schedule!, start_date: '2026-10-01', end_date: '2026-10-31' } }} />)
    expect(screen.getByText(/Regenerate to cover today/)).toBeInTheDocument()
  })
})
