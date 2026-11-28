import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WatchModePicker } from './WatchModePicker'

const rpc = vi.fn()
let tier = 'triple'
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }))
vi.mock('../../lib/queryClient', () => ({ queryClient: { invalidateQueries: vi.fn() } }))
vi.mock('../../auth/AuthGate', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, profile: { vessel_id: 'v1', product_tier: tier } }) }))

describe('WatchModePicker', () => {
  beforeEach(() => { rpc.mockReset(); tier = 'triple' })

  it('offers all three modes as free and marks the current one', () => {
    render(<WatchModePicker />)
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Solo Watch.*1 watch lane · Free/),
      expect.stringMatching(/Dual Watch.*Up to 2 watch lanes · Free/),
      expect.stringMatching(/Triple Watch.*Up to 3 watch lanes · Free/),
    ])
    expect(screen.getByRole('radio', { name: /Triple Watch/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('switches through the set_watch_mode RPC and confirms', async () => {
    rpc.mockResolvedValue({ error: null })
    render(<WatchModePicker />)
    await userEvent.click(screen.getByRole('radio', { name: /Dual Watch/ }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_watch_mode', { p_tier: 'dual' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Switched to Dual Watch.')
  })

  it('does nothing when the current mode is clicked, and shows a refusal', async () => {
    render(<WatchModePicker />)
    await userEvent.click(screen.getByRole('radio', { name: /Triple Watch/ }))
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ error: { message: 'Solo Watch runs 1 watch lane. You run 2 — remove 1 in Watch configuration first, then switch.' } })
    await userEvent.click(screen.getByRole('radio', { name: /Solo Watch/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/remove 1 in Watch configuration first/)
  })
})
