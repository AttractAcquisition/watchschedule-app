import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Login from './Login'

const m = vi.hoisted(() => ({
  signUp: vi.fn(), signIn: vi.fn(), resend: vi.fn(),
}))
vi.mock('../auth/AuthGate', () => ({ useAuth: () => ({ loading: false, session: null, zone: 'login' }) }))
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { signUp: m.signUp, signInWithPassword: m.signIn, resend: m.resend } },
}))

function fill(email: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'hunter22!' } })
}
const renderLogin = (mode: 'signin' | 'signup') => render(<MemoryRouter><Login initialMode={mode} /></MemoryRouter>)

beforeEach(() => { vi.clearAllMocks(); m.resend.mockResolvedValue({ error: null }) })

describe('email verification at sign-up', () => {
  it('sends the redirect with sign-up and shows the check-your-inbox screen when no session comes back', async () => {
    m.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null })
    renderLogin('signup')
    fill('captain@vessel.com')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument()
    expect(screen.getByText('captain@vessel.com')).toBeInTheDocument()
    expect(m.signUp.mock.calls[0][0].options.emailRedirectTo).toMatch(/\/$/)
    // the resend button is cooling down right after the first send
    expect(screen.getByRole('button', { name: /Resend email \(\d+s\)/ })).toBeDisabled()
  })

  it('an already-registered address (no identities) is reported, not treated as a new sign-up', async () => {
    m.signUp.mockResolvedValue({ data: { session: null, user: { identities: [] } }, error: null })
    renderLogin('signup')
    fill('taken@vessel.com')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText(/already registered/i)).toBeInTheDocument()
    expect(screen.queryByText('Check your inbox')).toBeNull()
  })

  it('with auto-confirm still on (a session is returned) nothing changes', async () => {
    m.signUp.mockResolvedValue({ data: { session: { access_token: 'x' }, user: { identities: [{}] } }, error: null })
    renderLogin('signup')
    fill('captain@vessel.com')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(m.signUp).toHaveBeenCalled())
    expect(screen.queryByText('Check your inbox')).toBeNull()
  })

  it('"Use a different email" returns to the form', async () => {
    m.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null })
    renderLogin('signup')
    fill('typo@vessel.com')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use a different email' }))
    expect(await screen.findByText('Set up your vessel')).toBeInTheDocument()
  })
})

describe('signing in before verifying', () => {
  it('explains, and offers a resend that uses the typed address', async () => {
    m.signIn.mockResolvedValue({ data: {}, error: new Error('Email not confirmed') })
    renderLogin('signin')
    fill('captain@vessel.com')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/verify your email first/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }))
    await waitFor(() => expect(m.resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'captain@vessel.com' })))
  })
})
