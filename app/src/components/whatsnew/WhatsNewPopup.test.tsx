import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../../lib/queryClient'

let done = false
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: vi.fn(), from: () => ({ select: () => ({ eq: () => Promise.resolve({ count: done ? 1 : 0, error: null }) }) }) },
}))
vi.mock('../../auth/AuthGate', () => ({
  useAuth: () => ({ session: { user: { id: 'u1' } }, profile: { referral_code: 'ABCDEFGH', created_at: '2026-01-01T00:00:00Z' } }),
}))
import WhatsNewPopup from './WhatsNewPopup'

const wrap = () => render(<QueryClientProvider client={queryClient}><WhatsNewPopup /></QueryClientProvider>)

describe('WhatsNewPopup', () => {
  beforeEach(() => { localStorage.clear(); queryClient.clear(); done = false })

  it('walks list -> feedback -> tutorial -> finish and then stays closed', async () => {
    wrap()
    expect(await screen.findByText(/Hey Seafarers/)).toBeTruthy()
    expect(screen.getByText(/You and 35 other vessels/)).toBeTruthy()
    fireEvent.click(screen.getByText('Next'))
    expect(await screen.findByText(/we appreciate your feedback|We appreciate your feedback/i)).toBeTruthy()
    fireEvent.click(screen.getByText('Skip'))
    expect(document.querySelector('video')?.getAttribute('src')).toContain('/storage/v1/object/public/app-media/tutorial/watchschedule-onboarding-1080p.mp4')
    fireEvent.click(screen.getByText('Finish'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('ws_whatsnew_u1')).toBe('2026-12-07')
  })

  it('skips the feedback screen when feedback was already given', async () => {
    done = true
    wrap()
    fireEvent.click(await screen.findByText('Next'))
    expect(document.querySelector('video')).toBeTruthy()
  })
})
