import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import TodayChart from '../components/TodayChart.jsx'
import PoolDetails from '../pages/PoolDetails.jsx'
import { fetchAvailableDates, fetchCurrentData, fetchDateData } from '../services/api.js'

vi.mock('../contexts/Planning.jsx', () => ({
  usePlanning: () => ({ now: { day: '2026-12-19', minutes: 603, weekday: 6 }, calendars: {} }),
}))
vi.mock('../services/api.js', () => ({
  fetchCurrentData: vi.fn(), fetchAvailableDates: vi.fn(), fetchDateData: vi.fn(),
  fetchTypical: vi.fn(async () => ({})), fetchHeatmap: vi.fn(async () => ({})),
}))
vi.mock('../components/LineChart.jsx', () => ({
  default: ({ series }) => <div data-testid="series">{JSON.stringify(series)}</div>,
}))

const current = {
  date: ['2026-12-19 10:00'], lastdate: '19.12.2026 10:00', session_id: 'first',
  small: [3], sport: [12], family: [15], ice: [0], lastsmall: 3, small_percent: 10,
}
const archive = { date: ['2026-12-15 10:00'], sport: [1], small: [22], family: [3], ice: [4] }
const dateList = { dates: ['2026-12-04', '2026-12-15', '2026-12-19'] }
const expired = Object.assign(new Error('session'), { status: 401 })
const previous = () => screen.getByRole('button', { name: 'Poprzedni dzień z pomiarami' })
const next = () => screen.getByRole('button', { name: 'Następny dzień z pomiarami' })
const input = () => screen.getByLabelText('Wybierz datę')

let client
beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } })
  fetchCurrentData.mockResolvedValue(current)
  fetchAvailableDates.mockResolvedValue(dateList)
  fetchDateData.mockResolvedValue(archive)
})
afterEach(() => { cleanup(); client.clear() })

describe.each(['dashboard', 'details'])('archive in %s', (page) => {
  function mount() {
    render(
      <QueryClientProvider client={client}><ThemeProvider>
        <MemoryRouter initialEntries={['/pool/small']}>
          {page === 'dashboard' ? <TodayChart /> :
            <Routes><Route path="/pool/:id" element={<PoolDetails />} /></Routes>}
        </MemoryRouter>
      </ThemeProvider></QueryClientProvider>,
    )
  }

  it('jumps over gaps, stops at both ends and restores today', async () => {
    mount()
    await waitFor(() => expect(input()).toHaveAttribute('min', '2026-12-04'))
    expect(next()).toBeDisabled()
    fireEvent.click(previous())
    await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('22'))
    expect(input()).toHaveValue('2026-12-15')
    fireEvent.click(previous())
    expect(input()).toHaveValue('2026-12-04')
    expect(previous()).toBeDisabled()
    fireEvent.click(next())
    expect(input()).toHaveValue('2026-12-15')
    fireEvent.change(input(), { target: { value: '2026-12-11' } })
    expect(await screen.findByText(/Brak danych z dnia 11.12.2026/)).toBeInTheDocument()
    expect(input()).toHaveValue('2026-12-15')
    fireEvent.click(screen.getByRole('button', { name: 'Dzisiaj' }))
    expect(input()).toHaveValue('2026-12-19')
    expect(screen.queryByText(/Brak danych z dnia/)).not.toBeInTheDocument()
    expect(fetchDateData.mock.calls.map(args => args[0])).toEqual(['2026-12-15', '2026-12-04'])
    expect(fetchAvailableDates).toHaveBeenCalledTimes(1)
  })

  it.each([401, 403])('renews an expired session exactly once after HTTP %i', async status => {
    fetchCurrentData.mockResolvedValueOnce(current).mockResolvedValueOnce({ ...current, session_id: 'renewed' })
    fetchDateData.mockRejectedValueOnce({ status })
    mount()
    await waitFor(() => expect(previous()).toBeEnabled())
    fireEvent.click(previous())
    await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('22'))
    expect(fetchDateData.mock.calls.map(args => args.slice(0, 2))).toEqual([
      ['2026-12-15', 'first'], ['2026-12-15', 'renewed'],
    ])
    expect(fetchCurrentData).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('stops after the second denial, then lets the user retry without losing the date', async () => {
    fetchDateData.mockRejectedValueOnce(expired).mockRejectedValueOnce(expired)
    mount()
    await waitFor(() => expect(previous()).toBeEnabled())
    fireEvent.click(previous())
    await screen.findByText('Nie udało się pobrać pomiarów.')
    expect(fetchDateData).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Ponów pobieranie wykresu' }))
    await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('22'))
    expect(input()).toHaveValue('2026-12-15')
    expect(fetchDateData).toHaveBeenCalledTimes(3)
  })

  it('allows a typed past date when just the list request failed', async () => {
    fetchAvailableDates.mockRejectedValueOnce(new Error('unavailable'))
    mount()
    const retry = await screen.findByRole('button', { name: 'Ponów pobieranie listy dni' })
    expect(previous()).toBeDisabled()
    fireEvent.change(input(), { target: { value: '2026-12-15' } })
    await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('22'))
    fireEvent.click(retry)
    await waitFor(() => expect(previous()).toBeEnabled())
    expect(input()).toHaveValue('2026-12-15')
  })

  it('never classifies a missing session as an empty day', async () => {
    fetchCurrentData.mockResolvedValueOnce({ ...current, session_id: null })
    mount()
    await waitFor(() => expect(previous()).toBeEnabled())
    fireEvent.click(previous())
    fireEvent.click(await screen.findByRole('button', { name: 'Ponów pobieranie wykresu' }))
    await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('22'))
    expect(fetchDateData).toHaveBeenCalledTimes(1)
  })
})
