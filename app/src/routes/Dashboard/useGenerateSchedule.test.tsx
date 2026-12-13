import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useGenerateSchedule } from './useGenerateSchedule'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke } } }))
const done = vi.fn()
function Host() {
  const { confirmation, generate } = useGenerateSchedule()
  return <>{confirmation}<button onClick={() => void generate(true).then(done)}>Generate</button></>
}
const challenge = { requires_manual_consent: true, token: 'first', start_date: '2027-01-01', end_date: '2027-01-03',
  watches: [{ date: '2027-01-01', name: 'Sam', lane: 'Deck' }] }

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  done.mockReset()
  invoke.mockReset().mockResolvedValueOnce({ data: challenge })
  render(<Host />)
  fireEvent.click(screen.getByText('Generate'))
})

it('lists the people and allows cancellation without publishing', async () => {
  expect(await screen.findByText('Sam')).toBeInTheDocument()
  expect(screen.getByText('Fri 1 Jan 2027')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Keep watches'))
  await waitFor(() => expect(done).toHaveBeenCalledWith(null))
  expect(invoke).toHaveBeenCalledTimes(1)
})

it('requires fresh consent for a different assignment before publishing', async () => {
  invoke.mockResolvedValueOnce({ data: { ...challenge, token: 'second', watches: [{ ...challenge.watches[0], name: 'Jo' }] } })
    .mockResolvedValueOnce({ data: { schedule_id: 'new' } })
  fireEvent.click(await screen.findByText('Replace and generate'))
  expect(await screen.findByText('Jo')).toBeInTheDocument()
  expect(done).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Replace and generate'))
  await waitFor(() => expect(done).toHaveBeenCalledWith({ schedule_id: 'new' }))
  expect(invoke).toHaveBeenLastCalledWith('generate-schedule', { body: { regenerate: true, replace_manual: 'second' } })
})
