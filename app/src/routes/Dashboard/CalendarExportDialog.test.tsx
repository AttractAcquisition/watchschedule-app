import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarExportDialog } from './CalendarExportDialog'
import { rotaIcs } from './calendarExport'
import type { DashboardData } from './useDashboardData'

const crew = [['a', 'Alexander Thomas'], ['j', 'Jessica Kreiner']].map(([id, full_name]) => ({ id, full_name, position: 'Deckhand', department: 'deck', eligible: true }))
const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11']
const data = {
  assignments: days.map((d, i) => ({ lane_id: 'l', crew_id: i % 2 ? 'j' : 'a', watch_date: d, day_type: 'weekday', is_friday: false, is_manual: false })),
  scheduledDates: days, lanes: [{ id: 'l', label: 'Lane 1', departments: ['deck'], position: 1 }],
  crew, crewById: new Map(crew.map((c) => [c.id, c])),
  charters: [{ id: 'c', start_date: '2026-12-10', end_date: '2026-12-12', label: 'Owner trip' }], leave: [],
} as unknown as DashboardData
const dec = { start: '2026-12-01', end: '2026-12-31' }

describe('rota → .ics', () => {
  it('whole vessel: every watch in the span, none on a charter pause', () => {
    const r = rotaIcs(data, 'M/Y Test', { ...dec, crewId: null, includeCharters: true })
    expect(r.count).toBe(3)
    expect(r.ics.match(/SUMMARY:Watch · /g)).toHaveLength(3)
    expect(r.ics).toContain('SUMMARY:Charter · Owner trip (rotation paused)')
    expect(r.filename).toBe('m-y-test-watches-2026-12-01-to-2026-12-31.ics')
  })
  it('one crew member: only their watches, titled for their own calendar', () => {
    const r = rotaIcs(data, 'M/Y Test', { ...dec, crewId: 'a', includeCharters: false })
    expect(r.count).toBe(2)
    expect(r.ics).toContain('X-WR-CALNAME:Alexander Thomas — watches (M/Y Test)')
    expect(r.ics).not.toContain('Charter')
    expect(r.filename).toContain('alexander-thomas')
  })
})

describe('CalendarExportDialog', () => {
  beforeEach(() => { URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn() })

  it('explains Apple, Outlook and Google, and downloads the chosen scope', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<CalendarExportDialog data={data} vesselName="M/Y Test" />)
    await userEvent.click(screen.getByRole('button', { name: /add to calendar/i }))
    for (const app of ['Apple Calendar', 'Outlook', 'Google Calendar']) expect(screen.getByText(`${app}:`)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-12' } })
    fireEvent.change(screen.getByLabelText('Whose watches'), { target: { value: 'j' } })
    expect(screen.getByText('1 watch as all-day events.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /download .ics/i }))
    expect(click).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Downloaded 1 watch')
  })

  it('refuses a range over a year', async () => {
    render(<CalendarExportDialog data={data} vesselName="M/Y Test" />)
    await userEvent.click(screen.getByRole('button', { name: /add to calendar/i }))
    await userEvent.click(screen.getByRole('radio', { name: 'Date range' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2028-01-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent(/at most a year/)
    expect(screen.getByRole('button', { name: /download .ics/i })).toBeDisabled()
  })
})
