import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RemoveWatches } from './RemoveWatches'

const invoke = vi.fn()
const schedules = vi.fn()
vi.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ select: () => ({ eq: () => ({ order: () => schedules() }) }) }),
  },
}))
vi.mock('../../auth/AuthGate', () => ({ useAuth: () => ({ profile: { vessel_id: 'v1' } }) }))

const renderIt = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><RemoveWatches /></QueryClientProvider>)
}

describe('RemoveWatches', () => {
  beforeEach(() => { invoke.mockReset(); schedules.mockReset(); schedules.mockResolvedValue({ data: [], error: null }) })

  it('removes one chosen month after a confirm, sending exactly that window', async () => {
    invoke.mockResolvedValue({ data: { applied: true, removed: { start: '2027-01-01', end: '2027-01-31', watches: 31 } }, error: null })
    renderIt()
    await userEvent.click(screen.getByLabelText(/a month/i))
    fireEvent.change(screen.getByLabelText(/^month$/i), { target: { value: '2027-01' } })
    expect(screen.getByText(/1 Jan – 31 Jan 2027/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /remove these watches/i }))
    const dialog = screen.getByRole('dialog')
    expect(invoke).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /remove watches/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('restore-rota', { body: { action: 'remove_range', start_date: '2027-01-01', end_date: '2027-01-31' } }))
    expect(await screen.findByText(/Removed 31 watches from 1 Jan – 31 Jan 2027/)).toBeInTheDocument()
  })

  it('lists live removals with an undo', async () => {
    schedules.mockResolvedValue({ data: [
      { id: 'r1', start_date: '2099-01-01', end_date: '2099-01-31', generated_at: '2026-11-28T10:00:00Z', rota_snapshot: { removed: true, removed_watches: 31 } },
      { id: 'g1', start_date: '2099-01-01', end_date: '2099-03-31', generated_at: '2026-11-20T10:00:00Z', rota_snapshot: { lanes: [] } },
    ], error: null })
    invoke.mockResolvedValue({ data: { applied: true }, error: null })
    renderIt()
    await userEvent.click(await screen.findByRole('button', { name: /undo/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('restore-rota', { body: { action: 'undo_removal', source_schedule_id: 'r1' } }))
    expect(screen.getAllByRole('button', { name: /undo/i })).toHaveLength(1)
  })

  // Production, Legacy 4 (29 Nov 2026): the calendar was cleared on 24 Nov and
  // December and January generated afterwards. Those are on the calendar, so
  // the old marker must not block removing them.
  it('is always offered — a past clear marker does not block it', () => {
    renderIt()
    expect(screen.getByRole('button', { name: /remove these watches/i })).toBeInTheDocument()
    expect(screen.queryByText(/Restore it first/i)).toBeNull()
  })
})
