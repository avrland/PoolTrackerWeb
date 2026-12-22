import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import OccupancyHeatmap from '../components/OccupancyHeatmap.jsx'
import { POOLS } from '../facilities.js'
import { fetchHeatmap } from '../services/api.js'

vi.mock('../services/api.js', () => ({ fetchHeatmap: vi.fn() }))
const now = { day: '2026-12-21', weekday: 1, minutes: 602 }
const data = {
  small: [{ 10: { people: 12, days: 4 }, 12: { people: 0, days: 1 } }, { 10: { people: 4, days: 3 } }],
  sport: [{ 10: { people: 30, days: 2 } }],
}
let client
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  fetchHeatmap.mockReset().mockResolvedValue(data)
})
afterEach(() => { cleanup(); client.clear() })

function view(pool = POOLS[0], clock = now) {
  return <QueryClientProvider client={client}>
    <OccupancyHeatmap key={pool.id} pool={pool} now={clock} />
  </QueryClientProvider>
}

it('selects the current hour, switches units and keeps zero distinct from a missing hour', async () => {
  render(view())
  expect(screen.getByText('Średnia z ostatnich 4 tygodni')).toBeInTheDocument()
  const current = await screen.findByRole('button', { name: /Poniedziałek · 10:00–11:00/ })
  expect(current).toHaveAttribute('aria-pressed', 'true')
  expect(current).toHaveTextContent('40%')
  expect(screen.getByText('Średnia z 4 dni pomiarowych')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Osoby' }))
  expect(current).toHaveTextContent(/^12$/)
  fireEvent.keyDown(current, { key: 'ArrowRight' })
  const zero = screen.getByRole('button', { name: /Poniedziałek · 12:00/ })
  expect(zero).toHaveFocus()
  expect(zero).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('0 osób · 0%')).toBeInTheDocument()
  expect(screen.getByText('Średnia z 1 dnia pomiarowego')).toBeInTheDocument()
  fireEvent.keyDown(zero, { key: 'ArrowRight' })
  expect(screen.getByRole('button', { name: /Wtorek · 10:00/ })).toHaveFocus()
  expect(screen.getByText('4 osoby · 13%')).toBeInTheDocument()
  expect(fetchHeatmap).toHaveBeenCalledTimes(1)
})

it('shares a snapshot across facilities and requests a new one after Warsaw midnight', async () => {
  const { rerender } = render(view())
  await screen.findByText('12 osób · 40%')
  rerender(view(POOLS[1]))
  expect(screen.getByText('30 osób · 25%')).toBeInTheDocument()
  expect(fetchHeatmap).toHaveBeenCalledTimes(1)
  fetchHeatmap.mockResolvedValue({ sport: [] })
  rerender(view(POOLS[1], { day: '2026-12-22', weekday: 2, minutes: 0 }))
  expect(await screen.findByText('Brak pomiarów z ostatnich 4 tygodni.')).toBeInTheDocument()
  expect(fetchHeatmap).toHaveBeenCalledTimes(2)
})

it('retries a failed request and ignores invalid observations', async () => {
  fetchHeatmap.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    small: [{ 10: { people: -1, days: 4 }, 12: { people: 1, days: 5 }, 13: { people: null, days: 2 } }],
  })
  render(view())
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
  expect(await screen.findByText('Brak pomiarów z ostatnich 4 tygodni.')).toBeInTheDocument()
})
