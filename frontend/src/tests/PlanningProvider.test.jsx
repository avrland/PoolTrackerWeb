import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PlanningProvider, usePlanning } from '../contexts/Planning.jsx'
import { fetchTimetable } from '../services/api.js'

vi.mock('../services/api.js', () => ({ fetchTimetable: vi.fn() }))

let client
function Clock() {
  const { now, calendars } = usePlanning()
  return <p>{now.day} · {now.minutes} · {calendars.sport?.day ?? 'brak'}</p>
}

function mount() {
  return render(
    <QueryClientProvider client={client}>
      <PlanningProvider><Clock /></PlanningProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-06-30T21:59:50Z'))
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity } } })
  fetchTimetable.mockReset().mockImplementation(async day => ({ sport: { day } }))
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.useRealTimers()
})

it('refreshes the date at Warsaw midnight and when a hidden tab returns', async () => {
  const view = mount()
  await act(async () => vi.advanceTimersByTimeAsync(50))
  expect(screen.getByText('2026-06-30 · 1439 · 2026-06-30')).toBeInTheDocument()
  await act(async () => vi.advanceTimersByTimeAsync(15_000))
  expect(screen.queryByText(/0 · 2026-06-30$/)).not.toBeInTheDocument()
  await act(async () => vi.advanceTimersByTimeAsync(50))
  expect(screen.getByText('2026-07-01 · 0 · 2026-07-01')).toBeInTheDocument()
  vi.setSystemTime(new Date('2026-07-01T08:07:00Z'))
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.getByText('2026-07-01 · 607 · 2026-07-01')).toBeInTheDocument()
  expect(fetchTimetable.mock.calls).toEqual([['2026-06-30'], ['2026-07-01']])
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('rechecks partial calendars after one minute and full responses after ten', async () => {
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
  fetchTimetable.mockResolvedValueOnce({ sport: null })
  mount()
  await act(async () => vi.advanceTimersByTimeAsync(59_900))
  expect(fetchTimetable).toHaveBeenCalledTimes(1)
  await act(async () => vi.advanceTimersByTimeAsync(200))
  expect(fetchTimetable).toHaveBeenCalledTimes(2)
  expect(screen.getByText('2026-12-19 · 661 · 2026-12-19')).toBeInTheDocument()
  await act(async () => vi.advanceTimersByTimeAsync(590_000))
  expect(fetchTimetable).toHaveBeenCalledTimes(2)
  await act(async () => vi.advanceTimersByTimeAsync(12_000))
  expect(fetchTimetable).toHaveBeenCalledTimes(3)
})
