import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintScheduleDialog } from './PrintScheduleDialog'
import type { DashboardData } from './useDashboardData'

const data = (scheduledDates: string[], assignments: { watch_date: string }[] = []) =>
  ({ scheduledDates, assignments }) as unknown as DashboardData

describe('PrintScheduleDialog', () => {
  it('offers every month holding a rota, newest first', async () => {
    render(<PrintScheduleDialog data={data(['2026-09-10', '2026-11-05', '2026-12-02'])} onPrint={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['December 2026', 'November 2026', 'September 2026'])
  })

  // The month being looked at, not merely the newest schedule.
  it('prints the chosen month, not the current schedule', async () => {
    const onPrint = vi.fn()
    render(<PrintScheduleDialog data={data(['2026-09-10', '2026-12-02'])} onPrint={onPrint} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    await userEvent.selectOptions(screen.getByLabelText('Month'), '2026-09')
    await userEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(onPrint).toHaveBeenCalledWith({ start: '2026-09-01', end: '2026-09-30', format: 'calendar' })
  })

  it('says how many days it will print', async () => {
    render(<PrintScheduleDialog data={data(['2026-11-05', '2026-11-06'])} onPrint={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    expect(screen.getByText(/2 days rostered/)).toBeInTheDocument()
  })

  it('is unavailable when nothing is rostered anywhere', () => {
    render(<PrintScheduleDialog data={data([])} onPrint={vi.fn()} />)
    expect(screen.getByRole('button', { name: /print or save as pdf/i })).toBeDisabled()
  })

  it('cancelling prints nothing', async () => {
    const onPrint = vi.fn()
    render(<PrintScheduleDialog data={data(['2026-11-05'])} onPrint={onPrint} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onPrint).not.toHaveBeenCalled()
  })

  it('warns that the browser dialog decides printer or PDF', async () => {
    render(<PrintScheduleDialog data={data(['2026-11-05'])} onPrint={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    expect(screen.getByText(/browser opens its own print dialog/i)).toBeInTheDocument()
  })

  // 30 Nov 2026 — "How do I print as a calendar and not a list?"
  it('prints as a calendar by default, and offers List and By crew', async () => {
    const onPrint = vi.fn()
    render(<PrintScheduleDialog data={data(['2026-11-05'])} onPrint={onPrint} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    expect(screen.getByRole('radio', { name: 'Calendar' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'By crew' }))
    await userEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(onPrint).toHaveBeenCalledWith({ start: '2026-11-01', end: '2026-11-30', format: 'crew' })
  })

  it('prints a date range, capped at three months', async () => {
    const onPrint = vi.fn()
    render(<PrintScheduleDialog data={data(['2026-11-05', '2026-12-20'])} onPrint={onPrint} />)
    await userEvent.click(screen.getByRole('button', { name: /print or save as pdf/i }))
    await userEvent.click(screen.getByRole('radio', { name: 'Date range' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-03-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent(/at most three months/)
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-31' } })
    expect(screen.getByText(/2 days rostered/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'List' }))
    await userEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(onPrint).toHaveBeenCalledWith({ start: '2026-11-01', end: '2026-12-31', format: 'list' })
  })
})

it('offers the saved format again after a one-off override', async () => {
  const onPrint = vi.fn()
  render(<PrintScheduleDialog defaultFormat="crew" data={data(['2026-12-02'])} onPrint={onPrint} />)
  const open = screen.getByRole('button', { name: /print or save as pdf/i })
  await userEvent.click(open)
  expect(screen.getByLabelText('By crew')).toBeChecked()
  await userEvent.click(screen.getByLabelText('List'))
  await userEvent.click(screen.getByRole('button', { name: /continue/i }))
  expect(onPrint).toHaveBeenCalledWith(expect.objectContaining({ format: 'list' }))
  await userEvent.click(open)
  expect(screen.getByLabelText('By crew')).toBeChecked()
})
