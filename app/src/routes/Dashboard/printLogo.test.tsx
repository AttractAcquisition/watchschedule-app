import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { defaults } from './printLayout'
import { prepareLogo, usePrintLogo } from './printLogo'

const api = vi.hoisted(() => ({
  upload: vi.fn(), remove: vi.fn(), updateUser: vi.fn(),
}))
vi.mock('../../auth/AuthGate', () => ({ useAuth: () => ({
  profile: { vessel_id: 'boat' }, session: { user: { id: 'officer', user_metadata: {} } },
}) }))
vi.mock('../../lib/supabase', () => ({ supabase: { storage: { from: () => api }, auth: api } }))

function setup() {
  const client = new QueryClient()
  return renderHook(usePrintLogo, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result.current
}

it('saves only the private logo reference in user metadata', async () => {
  const { saveLayout } = setup()
  api.upload.mockResolvedValueOnce({})
  api.updateUser.mockResolvedValueOnce({})
  const png = new Blob(['test'])
  const saved = await saveLayout(defaults, png)
  expect(api.upload).toHaveBeenCalledWith(`boat/officer/${saved.logoId}.png`, png)
  expect(api.updateUser).toHaveBeenCalledWith({ data: { print_layout: { ...defaults, logoId: expect.any(String) } } })
})

it('cleans up the new image when the preferences cannot be saved', async () => {
  const { saveLayout } = setup()
  api.upload.mockResolvedValueOnce({})
  api.updateUser.mockResolvedValueOnce({ error: new Error('failed') })
  await expect(saveLayout(defaults, new Blob())).rejects.toThrow('failed')
  expect(api.remove).toHaveBeenCalledWith([api.upload.mock.calls[api.upload.mock.calls.length - 1]?.[0]])
})

it('rejects unsupported images before decoding them', async () => {
  await expect(prepareLogo(new File(['test'], 'logo.svg', { type: 'image/svg+xml' }))).rejects.toThrow(/PNG/)
})
