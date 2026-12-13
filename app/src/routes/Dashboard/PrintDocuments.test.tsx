import { defaults, readLayout } from './printLayout'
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
  it('calendar: a month grid with full names and charters, printed landscape; no leave starts or gap markers', () => {
    const { container } = render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="calendar" />)
    expect(screen.getByText('Watch schedule · December 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Alexander Thomas').length).toBe(3)
    expect(screen.getAllByText('Jessica Kreiner').length).toBe(2)
    expect(screen.queryByText(/gap/)).toBeNull()
    expect(screen.getAllByText(/Paused — Owner trip/)).toHaveLength(3)
    expect(screen.queryByText(/🌙/)).toBeNull()
    expect(container.querySelector('style')!.textContent).toMatch(/size: A4 landscape/)
  })

  it('calendar: one page per month in a range', () => {
    const { container } = render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={{ start: '2026-11-20', end: '2027-01-10' }} format="calendar" />)
    expect(container.querySelectorAll('article')).toHaveLength(3)
    expect(container.querySelectorAll('article.break-after-page')).toHaveLength(2)
    expect(monthsBetween('2026-11-20', '2027-01-10')).toEqual(['2026-11', '2026-12', '2027-01'])
  })

  it('by crew: each person with their own watches, no leave lines', () => {
    render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="crew" />)
    const alex = screen.getByRole('heading', { name: 'Alexander Thomas' }).closest('section')!
    expect(within(alex).getByText('3 watches')).toBeInTheDocument()
    expect(within(alex).queryByText(/Leave/)).toBeNull()
    expect(within(alex).getByText('Tue 1 Dec')).toBeInTheDocument()
  })

  it('list: unchanged, one row per day with full names', () => {
    render(<SchedulePrintDoc data={data} vesselName="M/Y Test" period={december} format="list" />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByText('Alexander Thomas').length).toBe(3)
  })

  it('footer: generated stamp plus a centred "Made with / watchschedule.com"; no header branding or watch-mode badge', () => {
    for (const el of [
      <SchedulePrintDoc key="s" data={data} vesselName="M/Y Test" tier="Triple" period={december} format="calendar" />,
      <FairnessPrintDoc key="f" data={data} vesselName="M/Y Test" tier="Triple" />,
    ]) {
      const { container, unmount } = render(el)
      expect(screen.queryByLabelText('Watch Schedule')).toBeNull()
      expect(screen.queryByText(/triple watch/i)).toBeNull()
      expect(container.querySelector('footer')!.textContent).toMatch(/generated \d+ \w+ \d{4}, \d\d:\d\d/)
      expect(container.querySelector('footer')!.textContent).toMatch(/Made withwatchschedule\.com/)
      unmount()
    }
  })

  it('special days are shaded like weekends in every format', () => {
    const withSpecial = { ...data, specialDays: [{ id: 'x', name: 'Test day', month: 12, day: 2, year: null, weight: 1.5 }] } as unknown as DashboardData
    const { container } = render(<SchedulePrintDoc data={withSpecial} vesselName="M/Y Test" period={december} format="list" />)
    const row = [...container.querySelectorAll('tr')].find((r) => r.textContent?.includes('Wed 2 Dec'))!
    expect(row.className).toMatch(/bg-ws-print-weekend/)
    const normal = [...container.querySelectorAll('tr')].find((r) => r.textContent?.includes('Thu 3 Dec'))!
    expect(normal.className).not.toMatch(/bg-ws-print-weekend/)
  })
})

it('keeps the centered brand when hiding optional details in each schedule format', () => {
  const layout = { ...defaults, title: 'Night duty', timestamp: false, legend: false, paper: 'Letter' as const, orientation: 'portrait' as const }
  for (const format of ['list', 'crew', 'calendar'] as const) {
    const { container, unmount } = render(<SchedulePrintDoc layout={layout} format={format} data={data} vesselName="Test" period={december} />)
    expect(container.querySelector('style')).toHaveTextContent('size: Letter portrait')
    expect(container.querySelector('header')).toHaveTextContent('Night duty')
    expect(container.querySelector('footer')).toHaveTextContent('watchschedule.com')
    expect(container).not.toHaveTextContent(/generated|Friday \(weighted\)/)
    unmount()
  }
})

it('rejects invalid print preferences before interpolating CSS', () => {
  expect(readLayout({ print_layout: { ...defaults, paper: 'A4; } body { display:none' } })).toEqual(defaults)
})

it('keeps the previous centered heading preference when upgrading saved layouts', () => {
  const saved = readLayout({ print_layout: {
    title: 'Duty', centered: true, paper: 'Letter', orientation: 'auto', format: 'crew',
    density: 'large', shading: true, timestamp: true, legend: false,
  } })
  expect(saved).toMatchObject({ alignment: 'center', format: 'crew', title: 'Duty', logoId: null, showDates: true })
})

it.each(['left', 'center', 'right'] as const)('renders a %s logo and independent header text on each monthly page', logoPosition => {
  const layout = { ...defaults, logoPosition, heading: 'Bridge watch', note: 'Handover at 08:00', showTitle: false }
  const { container } = render(<SchedulePrintDoc layout={layout} logo="test.png" format="calendar"
    vesselName="Original" data={data} period={{ start: december.start, end: '2027-01-10' }} />)
  expect(screen.getAllByAltText('Vessel logo')).toHaveLength(2)
  expect(screen.getAllByText('Bridge watch')).toHaveLength(2)
  expect(screen.getAllByText('Handover at 08:00')).toHaveLength(2)
  expect(screen.getByText('January 2027')).toBeInTheDocument()
  expect(container.querySelector('header')).toHaveAttribute('data-position', logoPosition)
  expect(container).not.toHaveTextContent('Original')
  expect(container.querySelector('footer')).toHaveTextContent('watchschedule.com')
})

it('toggles calendar lane names independently of the month and daily labels', () => {
  const lanes = [{ ...data.lanes[0], label: 'Deck' }, { ...data.lanes[0], id: 'engine', label: 'Engine' }]
  const doc = (showLaneNames: boolean, showDates: boolean) => (
    <SchedulePrintDoc data={{ ...data, lanes }} vesselName="Vessel" period={december} format="calendar"
      layout={{ ...defaults, showLaneNames, showDates }} />
  )
  const { container, rerender } = render(doc(false, true))
  expect(container.querySelector('header')).not.toHaveTextContent('Deck · Engine')
  expect(container.querySelector('header')).toHaveTextContent('December 2026')
  expect(screen.getAllByText('Deck').length).toBeGreaterThan(0)
  rerender(doc(true, false))
  expect(container.querySelector('header')).toHaveTextContent('Deck · Engine')
  expect(container.querySelector('header')).not.toHaveTextContent('December 2026')
})

it('fills the calendar page by default and uses the selected format’s own row height in manual mode', () => {
  const { container, rerender } = render(<SchedulePrintDoc data={data} vesselName="Test" format="calendar" period={december} />)
  const sheet = container.querySelector<HTMLElement>('.ws-sheet')!
  expect(sheet.dataset.fit).toBe('true')
  const layout = readLayout({ print_layout: { ...defaults, fitCalendar: false, rowHeight: { calendar: 31, list: 12, crew: 8 } } })
  for (const format of ['calendar', 'list', 'crew'] as const) {
    rerender(<SchedulePrintDoc data={data} vesselName="Test" format={format} period={december} layout={layout} />)
    expect(sheet.dataset.fit).toBe('false')
    expect(sheet.style.getPropertyValue('--row-height')).toBe(layout.rowHeight[format] + 'mm')
  }
})
