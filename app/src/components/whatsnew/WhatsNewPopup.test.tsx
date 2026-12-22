import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../../lib/queryClient'

let done = false
let id = 'u1'
const seen = new Set<string>()
const claim = vi.fn(async (_name: string, args: {p_user_id:string; p_release:string}) => {
  const key = args.p_user_id + '/' + args.p_release
  const fresh = !seen.has(key)
  seen.add(key)
  return { data: fresh, error: null }
})
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: (...args: Parameters<typeof claim>) => claim(...args), from: () => ({ select: () => ({ eq: () => Promise.resolve({ count: done ? 1 : 0, error: null }) }) }) },
}))
vi.mock('../../auth/AuthGate', () => ({
  useAuth: () => ({ session: { user: { id } }, profile: { referral_code: 'ABCDEFGH', created_at: '2026-01-01T00:00:00Z' } }),
}))
import WhatsNewPopup from './WhatsNewPopup'

const wrap = () => render(<QueryClientProvider client={queryClient}><WhatsNewPopup /></QueryClientProvider>)

describe('WhatsNewPopup', () => {
  beforeEach(() => { localStorage.clear(); queryClient.clear(); done = false; seen.clear(); id = 'u1'; claim.mockClear() })

  it('walks list -> feedback -> tutorial -> finish and then stays closed', async () => {
    wrap()
    expect(await screen.findByText(/Hey Seafarers/)).toBeTruthy()
    expect(screen.getByText(/You and 35 other vessels/)).toBeTruthy()
    fireEvent.click(screen.getByText('Next'))
    expect(await screen.findByText(/we appreciate your feedback|We appreciate your feedback/i)).toBeTruthy()
    fireEvent.click(screen.getByText('Skip'))
    expect(document.querySelector('video')?.getAttribute('src')).toBe('/tutorial/watchschedule-onboarding.mp4')
    expect(document.querySelector('video')?.getAttribute('preload')).toBe('none')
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

  it('only shows once even if the first device never finished', async () => {
    const first = wrap()
    await screen.findByText('Hey Seafarers!')
    first.unmount()
    localStorage.clear()
    queryClient.clear()
    wrap()
    await vi.waitFor(() => expect(localStorage.getItem('ws_whatsnew_u1')).toBe('2026-12-07'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(claim).toHaveBeenCalledTimes(2)
  })

  it('silently migrates legacy completion and keeps accounts separate', async () => {
    localStorage.setItem('ws_whatsnew_u1','2026-12-07')
    const first = wrap()
    await vi.waitFor(() => expect(seen.has('u1/2026-12-07')).toBe(true))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()
    id = 'u2'
    wrap()
    expect(await screen.findByText('Hey Seafarers!')).toBeTruthy()
  })
})
