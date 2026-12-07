import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SpecialDaysManager } from './SpecialDaysManager'
import { describeSpecialDay, specialDayOn, validateSpecialDay } from '../../lib/specialDays'

const m = vi.hoisted(() => ({ insert: vi.fn(), del: vi.fn(), update: vi.fn(), rows: [] as unknown[] }))
vi.mock('../../auth/AuthGate', () => ({ useAuth: () => ({ profile: { vessel_id: 'v1' } }) }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ order: async () => ({ data: m.rows, error: null }) }) }) }),
      insert: m.insert,
      delete: () => ({ eq: m.del }),
      update: () => ({ eq: m.update }),
    }),
  },
}))

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SpecialDaysManager /></QueryClientProvider>)
beforeEach(() => {
  vi.clearAllMocks()
  m.rows = [
    { id: '1', name: 'Christmas Day', month: 12, day: 25, year: null, weight: '1.50' },
    { id: '2', name: "New Year's Eve", month: 12, day: 31, year: null, weight: '1.50' },
  ]
  m.insert.mockResolvedValue({ error: null }); m.del.mockResolvedValue({ error: null }); m.update.mockResolvedValue({ error: null })
})

describe('special days manager', () => {
  it('lists the presets and describes each date', async () => {
    renderIt()
    expect(await screen.findByText('Christmas Day')).toBeInTheDocument()
    expect(screen.getByText("New Year's Eve")).toBeInTheDocument()
    expect(screen.getAllByText('25 Dec · every year').length).toBe(1)
  })
  it('a preset can be removed', async () => {
    renderIt()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Christmas Day' }))
    await waitFor(() => expect(m.del).toHaveBeenCalledWith('id', '1'))
  })
  it('adds a yearly day with its weight; month and day are split from the date', async () => {
    renderIt()
    await screen.findByText('Christmas Day')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: "Owner's birthday" } })
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-03-14' } })
    fireEvent.change((document.getElementById('sd_weight') as HTMLInputElement), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /Add special day/ }))
    await waitFor(() => expect(m.insert).toHaveBeenCalledWith({ vessel_id: 'v1', name: "Owner's birthday", month: 3, day: 14, year: null, weight: 2 }))
  })
  it('"every year" off keeps just that year', async () => {
    renderIt()
    await screen.findByText('Christmas Day')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Charter guests leave' } })
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-04-02' } })
    fireEvent.click(screen.getByLabelText('Every year'))
    fireEvent.click(screen.getByRole('button', { name: /Add special day/ }))
    await waitFor(() => expect(m.insert.mock.calls[0][0]).toMatchObject({ month: 4, day: 2, year: 2027 }))
  })
  it('will not add without a name or date, or with a weight outside 1–3', async () => {
    renderIt()
    await screen.findByText('Christmas Day')
    expect(screen.getByRole('button', { name: /Add special day/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'X' } })
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-04-02' } })
    fireEvent.change((document.getElementById('sd_weight') as HTMLInputElement), { target: { value: '5' } })
    expect(screen.getByRole('button', { name: /Add special day/ })).toBeDisabled()
  })
})

describe('special day helpers', () => {
  const rows = [
    { id: 'a', name: 'Christmas', month: 12, day: 25, year: null, weight: 1.5 },
    { id: 'b', name: 'Christmas 2026 (big)', month: 12, day: 25, year: 2026, weight: 2 },
  ]
  it('matches by month and day, any year or one year, heaviest wins', () => {
    expect(specialDayOn(rows, '2025-12-25')?.id).toBe('a')
    expect(specialDayOn(rows, '2026-12-25')?.id).toBe('b')
    expect(specialDayOn(rows, '2026-12-24')).toBeNull()
    expect(specialDayOn(undefined, '2026-12-25')).toBeNull()
  })
  it('validates and describes', () => {
    expect(validateSpecialDay({ name: ' ', date: '', weight: 1 })).toEqual({ name: expect.any(String), date: expect.any(String), weight: expect.any(String) })
    expect(validateSpecialDay({ name: 'x', date: '2027-01-01', weight: 3 })).toEqual({})
    expect(describeSpecialDay({ month: 3, day: 14, year: 2027 })).toBe('14 Mar 2027')
  })
})
