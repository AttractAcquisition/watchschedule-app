import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import StepDetails from './StepDetails'

const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: m.rpc } }))
vi.mock('../../lib/queryClient', () => ({ queryClient: { invalidateQueries: vi.fn(async () => {}) } }))
vi.mock('../../auth/AuthGate', () => ({
  useAuth: () => ({ profile: { full_name: null, phone: null, email: 'captain@vessel.com' }, session: { user: { id: 'u1', email: 'captain@vessel.com' } } }),
}))

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); m.rpc.mockResolvedValue({ error: null }) })
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } })

describe('onboarding details step', () => {
  it('shows the login email read-only and pre-fills a stored referral code', () => {
    localStorage.setItem('ws_ref', 'ABCD2345')
    render(<StepDetails />)
    expect(screen.getByLabelText('Email')).toHaveValue('captain@vessel.com')
    expect(screen.getByLabelText('Email')).toBeDisabled()
    expect(screen.getByLabelText(/Referral code/)).toHaveValue('ABCD2345')
  })
  it('will not submit without name+surname, vessel and number', () => {
    render(<StepDetails />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(m.rpc).not.toHaveBeenCalled()
    expect(screen.getAllByRole('alert').length).toBe(3)
  })
  it('saves through the RPC (referral optional) and forgets the stored code', async () => {
    localStorage.setItem('ws_ref', 'ABCD2345')
    render(<StepDetails />)
    type('Name and surname', 'Alex Smith'); type('Vessel name', 'M/Y Serenity'); type('Contact number', '+27 82 123 4567')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(m.rpc).toHaveBeenCalledWith('save_onboarding_details', {
      p_full_name: 'Alex Smith', p_vessel_name: 'M/Y Serenity', p_phone: '+27 82 123 4567', p_referral_code: 'ABCD2345',
    }))
    await waitFor(() => expect(localStorage.getItem('ws_ref')).toBeNull())
  })
  it('sends no referral when the field is blank', async () => {
    render(<StepDetails />)
    type('Name and surname', 'Alex Smith'); type('Vessel name', 'M/Y Serenity'); type('Contact number', '0821234567')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(m.rpc).toHaveBeenCalled())
    expect(m.rpc.mock.calls[0][1].p_referral_code).toBeUndefined()
  })
  it('explains a bad referral code and keeps the form', async () => {
    m.rpc.mockResolvedValue({ error: { message: 'invalid_referral_code' } })
    render(<StepDetails />)
    type('Name and surname', 'Alex Smith'); type('Vessel name', 'M/Y Serenity'); type('Contact number', '0821234567'); type('Referral code', 'ZZZZZZZZ')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/doesn't match anyone/)).toBeInTheDocument()
    expect(screen.getByLabelText('Name and surname')).toHaveValue('Alex Smith')
  })
})
