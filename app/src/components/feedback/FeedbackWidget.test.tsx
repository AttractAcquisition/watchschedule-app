import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../../lib/queryClient'

const rpc = vi.fn()
let done = false
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ count: done ? 1 : 0, error: null }) }) }),
  },
}))
vi.mock('../../auth/AuthGate', () => ({
  useAuth: () => ({ session: { user: { id: 'u1' } }, profile: { referral_code: 'ABCDEFGH' } }),
}))
import FeedbackWidget from './FeedbackWidget'

const wrap = () => render(<QueryClientProvider client={queryClient}><FeedbackWidget /></QueryClientProvider>)

describe('FeedbackWidget', () => {
  beforeEach(() => { rpc.mockReset(); queryClient.clear(); done = false })

  it('requires both ratings, then submits and shows thanks', async () => {
    rpc.mockResolvedValue({ error: null })
    wrap()
    fireEvent.click(await screen.findByText('Feedback'))
    expect(screen.getByText(/100% off for 2 months/)).toBeTruthy()
    expect((screen.getByLabelText('Your referral link') as HTMLInputElement).value).toContain('ref=ABCDEFGH')
    fireEvent.click(screen.getByText('Send feedback'))
    expect(screen.getByRole('alert').textContent).toMatch(/both ratings/)
    expect(rpc).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByLabelText('4 of 5')[0])
    fireEvent.click(screen.getAllByLabelText('5 of 5')[1])
    fireEvent.click(screen.getByText('Send feedback'))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('submit_feedback', expect.objectContaining({ p_usefulness: 4, p_recommend: 5, p_source: 'widget' })))
    expect(await screen.findByText('Thank you')).toBeTruthy()
  })

  it('is not shown once feedback exists', async () => {
    done = true
    wrap()
    await waitFor(() => expect(screen.queryByText('Feedback')).toBeNull())
  })
})
