import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FairnessPanel, fairShare, leaveNote, vesselRate } from './FairnessPanel'
import type { DashboardData, LedgerRow } from './useDashboardData'

// Production, Legacy 4 (29 Nov 2026): Alex had stood 7 watches and Jess 8, yet
// Alex read "Above fair share". He goes on leave on 15 Dec, so he had 24
// available days to Jess's 42. The breakdown used to set his total against the
// raw vessel average (7 vs 7.4 — "below") beside "Above fair share".
const row = (crew_id: string, total: number, wd: number, we: number, balance: string): LedgerRow => ({
  crew_id, total_watches: total, weekday_watches: total - 2, weekend_watches: 2, friday_watches: 1,
  weekday_opportunities: wd, weekend_opportunities: we, last_watch_date: null, consecutive_run: 0,
  fairness_score: 90, balance, history_estimated: true,
} as unknown as LedgerRow)
const ledger = [
  row('alex', 7, 18, 6, 'over'), row('giulio', 7, 24, 8, 'over'), row('giuseppe', 7, 23, 8, 'over'),
  row('greta', 9, 31, 12, 'under'), row('jess', 8, 30, 12, 'under'), row('sienna', 8, 31, 12, 'under'), row('silvio', 6, 21, 8, 'under'),
]
const crew = [['alex', 'Alexander Thomas'], ['jess', 'Jessica Kreiner']].map(([id, full_name]) => ({ id, full_name, position: 'Deckhand', department: 'deck', eligible: true }))
const data = {
  ledger, crew, lanes: [{ id: 'l', label: 'Lane 1', departments: ['deck'], position: 1 }],
  leave: [{ id: 'lv', crew_member_id: 'alex', start_date: '2026-12-15', end_date: '2027-03-15' }],
  crewById: new Map(crew.map(c => [c.id, c])), assignments: [], charters: [], scheduledDates: [],
  schedule: null, settingsUpdatedAt: null, plannedStart: null, calendarCleared: false,
} as unknown as DashboardData

describe('fair share is measured against days available', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-29T12:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('explains Alex vs Jess with numbers that agree with the label', () => {
    const rate = vesselRate(ledger)
    expect(rate).toBeCloseTo(52 / 244, 6)
    expect(fairShare(ledger[0], rate)).toBeCloseTo(5.1, 1)
    expect(fairShare(ledger[4], rate)).toBeCloseTo(8.95, 2)
  })

  it('shows days available, the fair share for them, and the leave behind a short count', async () => {
    render(<FairnessPanel data={data} vesselName="Legacy 4" onPrint={() => {}} showExport={false} />)
    expect(screen.getByText('🌙 Leave 15 Dec – 15 Mar 2027')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Alexander Thomas/ }))
    const details = screen.getByText('Days available').closest('dl')!
    expect(within(details).getByText('24')).toBeInTheDocument()
    expect(within(details).getByText('5.1')).toBeInTheDocument()
    expect(within(details).getByText('+1.9')).toBeInTheDocument()
    expect(within(details).getByText('Above fair share')).toBeInTheDocument()
    expect(screen.queryByText('Vessel average')).toBeNull()
  })

  it('names current leave as "until", and says nothing once it is over', () => {
    const l = [{ id: 'x', crew_member_id: 'a', start_date: '2026-11-01', end_date: '2026-12-02' }]
    expect(leaveNote(l, '2026-11-29')).toBe('On leave until 2 Dec 2026')
    expect(leaveNote(l, '2026-12-03')).toBeNull()
  })
})

it('uses the weighted engine balance and allows inspection of counted dates', async () => {
  const view = { ...data, ledger: [{...ledger[0], weighted:true, deviation: -2.3, balance:'under',counted:['2027-01-03'], estimatedDates:['2027-01-03']}] }
  render(<FairnessPanel data={view} vesselName="Test" onPrint={()=>{}} showExport={false}/>)
  await userEvent.click(screen.getByRole('button',{name:/Alexander Thomas/}))
  expect(screen.getByText('-2.3')).toBeInTheDocument()
  expect(screen.queryByText('Fair share for those days')).toBeNull()
  expect(screen.getByText(/Estimated dates: 2027-01-03/)).toBeInTheDocument()
})
