import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { WatchCalendar } from './WatchCalendar'
import type { DashboardData } from './useDashboardData'

// The production case (28 Nov 2026): one crew member on leave 2 Nov – 2 Dec
// put a moon on every day of November, which read as "everyone is on leave".
const crew = [['s', 'Silvio Latkovic'], ['a', 'Alexander Thomas'], ['e', 'Elisa']]
  .map(([id, full_name]) => ({ id, full_name, position: 'Deckhand', department: 'deck', eligible: true }))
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
    // Full name from sm up; the phone grid shows the first name (both are in the DOM, CSS picks one).
    expect(marker).toHaveTextContent(/🌙 SilvioSilvio Latkovic/)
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

// 30 Nov 2026 — captain feedback: "the crew names were just letters", and
// "we need to offer a couple of view formats".
describe('WatchCalendar full names and View as', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-28T12:00:00Z'))
    try { window.localStorage.clear() } catch { /* ignore */ }
  })
  afterEach(() => vi.useRealTimers())

  it('month cells carry the full name (the first name is for phones only)', () => {
    render(<WatchCalendar data={data} />)
    expect(screen.getAllByText('Elisa').length).toBeGreaterThan(0)
    const cell = screen.getAllByTitle(/^Elisa · Deckhand/)[0]
    expect(cell.querySelector('.hidden.sm\\:block')).toHaveTextContent('Elisa')
    // No shortened "Firstname.X" form anywhere any more.
    expect(screen.queryByText(/\w\.[A-Z]$/)).toBeNull()
  })

  it('a two-word name is whole from sm up, first name on a phone', () => {
    const d = { ...data, assignments: data.assignments.map((a) => ({ ...a, crew_id: 'a' })) } as DashboardData
    render(<WatchCalendar data={d} />)
    const cell = screen.getAllByTitle(/^Alexander Thomas · Deckhand/)[0]
    expect(cell.querySelector('.sm\\:hidden')).toHaveTextContent('Alexander')
    expect(cell.querySelector('.hidden.sm\\:block')).toHaveTextContent('Alexander Thomas')
  })

  it('switches between Month, Week, List and By crew, and remembers the choice', async () => {
    const { unmount } = render(<WatchCalendar data={data} />)
    expect(screen.getByRole('radio', { name: 'Month' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(screen.getByText('23 Nov – 29 Nov 2026')).toBeInTheDocument()
    expect(screen.getAllByTitle(/^Elisa · Deckhand/)).toHaveLength(7)

    fireEvent.click(screen.getByRole('radio', { name: 'List' }))
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(31) // header + 30 days of November
    expect(within(table).getByText('Mon 2 Nov')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'By crew' }))
    const elisa = screen.getByText('Elisa').closest('li')!
    expect(within(elisa).getByText('30 watches')).toBeInTheDocument()
    const silvio = screen.getByText('Silvio Latkovic').closest('li')!
    expect(within(silvio).getByText('No watches this month.')).toBeInTheDocument()
    expect(within(silvio).getByText(/Leave 2 Nov – 2 Dec/)).toBeInTheDocument()

    unmount()
    render(<WatchCalendar data={data} />)
    expect(screen.getByRole('radio', { name: 'By crew' })).toHaveAttribute('aria-checked', 'true')
  })

  it('keeps the date you were on when switching views', () => {
    render(<WatchCalendar data={data} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('December 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(screen.getByText('30 Nov – 6 Dec 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Month' }))
    expect(screen.getByText('December 2026')).toBeInTheDocument()
  })
})

it('offers forward watches after December without enabling charter dates or changing past-day recording', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
  try {
    window.localStorage.clear()
    const onEdit = vi.fn()
    render(<WatchCalendar data={{ ...data, schedule: { ...data.schedule!, end_date: '2026-12-31' },
      charters: [{ id: 'c', start_date: '2027-01-02', end_date: '2027-01-02', label: 'Paused' }] }} onEdit={onEdit} />)
    fireEvent.click(screen.getByRole('button', { name: /Sun 27 Dec: unassigned/ }))
    expect(onEdit).toHaveBeenLastCalledWith({ laneId: 'l', laneLabel: 'Lane 1', date: '2026-12-27' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: /Fri 1 Jan: unassigned — add watch/ }))
    expect(onEdit).toHaveBeenLastCalledWith({ laneId: 'l', laneLabel: 'Lane 1', date: '2027-01-01', forward: true })
    expect(screen.queryByRole('button', { name: /Sat 2 Jan/ })).toBeNull()
  } finally { vi.useRealTimers() }
})
