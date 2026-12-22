import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import Forecast from '../pages/Forecast.jsx'

const query = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-query', () => ({ useQuery: query }))
vi.mock('../contexts/Planning.jsx', () => ({ usePlanning: () => ({ now: { day: '2026-12-20' } }) }))

const scores = { n: 1, ml: 3, base: 4 }
const entry = { current: { at: '2026-12-20T10:30:00+01:00', target: '2026-12-20T11:00:00+01:00', ml: 23, base: 14, count: 16 }, scores }
const data = {
  updated: entry.current.at, trained: entry.current.at, pools: { sport: entry, family: entry, small: entry },
  tomorrow: ['07:00', '07:15'].map((t, i) => ({ target: '2026-12-21T' + t + ':00+01:00', ml: 50 + i, base: 44 })),
  planScores: scores, recent: [{ pool: 'sport', ...entry.current, actual: 20 }],
}
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(data.updated))
  query.mockReturnValue({ data })
})
afterEach(() => vi.restoreAllMocks())

it('shows only three pools and lets the user inspect each quarter', () => {
  render(<Forecast />)
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(screen.queryByText(/lodowisko/i)).toBeNull()
  expect(screen.getAllByText('ML · 11:00')).toHaveLength(2)
  expect(screen.getByText('Statystyka · 11:00')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } })
  expect(screen.getByText('07:15 · ML 51 osób')).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '20' })).toBeVisible()
})

it('hides expired predictions and preserves past scores', () => {
  Date.now.mockReturnValue(Date.parse(data.updated) + 21 * 60000)
  render(<Forecast />)
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.getAllByText(/Brak aktualnej prognozy/)).toHaveLength(3)
  expect(screen.getByRole('table')).toBeVisible()
})

it('offers a retry when the worker has not published yet', () => {
  const refetch = vi.fn()
  query.mockReturnValue({ isError: true, refetch })
  render(<Forecast />)
  fireEvent.click(screen.getByRole('button'))
  expect(refetch).toHaveBeenCalledOnce()
})

it('distinguishes a stale database from a delayed worker', () => {
  query.mockReturnValue({ data: { ...data, latestReading: '2026-12-19T20:45:00+01:00' } })
  render(<Forecast />)
  expect(screen.getByText(/Ostatni odczyt w historii pochodzi z 19.12.2026/)).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
})
