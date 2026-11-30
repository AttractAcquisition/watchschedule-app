import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { SchedulePrintDoc, FairnessPrintDoc, monthsBetween } from './PrintDocuments'
import type { DashboardData } from './useDashboardData'

// 30 Nov 2026 — print formats and subtle branding (docs/print-and-export.md §2).
const crew = [['a', 'Alexander Thomas'], ['j', 'Jessica Kreiner']].map(([id, full_name]) => ({ id, full_name, position: 'Deckhand', department: 'deck', eligible: true }))
const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']
const data = {
  schedule: { id: 's', start_date: '2026-12-01', end_date: '2026-12-31', horizon_weeks: 5, generated_at: '2026-11-30' },
  assignments: days.map((d, i) => ({ lane_id: 'l', crew_id: i % 2 ? 'j' : 'a', watch_date: d, day_type: 'weekday', is_friday: false, is_manual: false })),
  scheduledDates: [...days, '2026-12-06'],
  lanes: [{ id: 'l', label: 'Lane 1', departments: ['deck'], position: 1 }],
  crew, crewById: new Map(crew.map((c) => [c.id, c])),
  charters: [{ id: 'c', start_date: '2026-12-10', end_date: '2026-12-12', label: 'Owner trip' }],
  leave: [{ id: 'lv', crew_member_id: 'a', start_date: '2026-12-15', end_date: '2027-03-15' }],
  ledger: [], settingsUpdatedAt: null, plannedStart: null, calendarCleared: false,
} as unknown as DashboardData
const december = { start: '2026-12-01', end: '2026-12-31' }

describe('print formats', () => {
  it('calendar: a month grid with full names, charters, leave and gaps, printed landscape', () => {
    const { container } = render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="calendar" />)
    expect(screen.getByText('Watch schedule · December 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Alexander Thomas').length).toBe(3)
    expect(screen.getAllByText('Jessica Kreiner').length).toBe(2)
    expect(screen.getByText('⚠ gap')).toBeInTheDocument()
    expect(screen.getAllByText(/Paused — Owner trip/)).toHaveLength(3)
    expect(screen.getByText('🌙 Alexander Thomas')).toBeInTheDocument()
    expect(container.querySelector('style')!.textContent).toMatch(/size: A4 landscape/)
  })

  it('calendar: one page per month in a range', () => {
    const { container } = render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={{ start: '2026-11-20', end: '2027-01-10' }} format="calendar" />)
    expect(container.querySelectorAll('article')).toHaveLength(3)
    expect(container.querySelectorAll('article.break-after-page')).toHaveLength(2)
    expect(monthsBetween('2026-11-20', '2027-01-10')).toEqual(['2026-11', '2026-12', '2027-01'])
  })

  it('by crew: each person with their own watches and leave', () => {
    render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="crew" />)
    const alex = screen.getByRole('heading', { name: 'Alexander Thomas' }).closest('section')!
    expect(within(alex).getByText('3 watches')).toBeInTheDocument()
    expect(within(alex).getByText(/Leave 15 Dec – 15 Mar 2027/)).toBeInTheDocument()
    expect(within(alex).getByText('Tue 1 Dec')).toBeInTheDocument()
  })

  it('list: unchanged, one row per day with full names', () => {
    render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="list" />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByText('Alexander Thomas').length).toBe(3)
  })

  it('carries subtle Watch Schedule branding on every print', () => {
    for (const el of [
      <SchedulePrintDoc key="s" data={data} vesselName="M/Y Test" period={december} format="calendar" />,
      <FairnessPrintDoc key="f" data={data} vesselName="M/Y Test" />,
    ]) {
      const { unmount } = render(el)
      expect(screen.getAllByLabelText('Watch Schedule').length).toBeGreaterThan(0)
      expect(screen.getAllByText(/Made with Watch Schedule · watchschedule.com/).length).toBeGreaterThan(0)
      unmount()
    }
  })
})
