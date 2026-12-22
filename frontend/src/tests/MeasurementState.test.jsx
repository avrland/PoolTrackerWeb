import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import CurrentStatus from '../components/CurrentStatus.jsx'
import FacilityGrid from '../components/FacilityGrid.jsx'
import TodayChart from '../components/TodayChart.jsx'
import HistoricalChart from '../components/HistoricalChart.jsx'
import { fetchAvailableDates, fetchCurrentData, fetchDateData, fetchHistoricalData } from '../services/api.js'

const clock = vi.hoisted(() => ({ day: '2026-12-19', minutes: 600, weekday: 6 }))
vi.mock('../contexts/Planning.jsx', () => ({
  usePlanning: () => ({ now: clock, calendars: {} }),
}))
vi.mock('../services/api.js', () => ({
  fetchCurrentData: vi.fn(), fetchAvailableDates: vi.fn(), fetchDateData: vi.fn(), fetchHistoricalData: vi.fn(),
}))
vi.mock('../components/LineChart.jsx', () => ({
  default: ({ series }) => <div data-testid="series">{JSON.stringify(series)}</div>,
}))

const current = {
  date: ['2026-12-19 10:00'], lastdate: '19.12.2026 10:00', session_id: 'first',
  small: [3], sport: [12], family: [15], ice: [0],
  lastsmall: 3, lastsport: 12, lastfamily: 15, lastice: 0,
  small_percent: 10, sport_percent: 10, family_percent: 10, ice_percent: 0,
}

let client
beforeEach(() => {
  vi.resetAllMocks()
  Object.assign(clock, { day: '2026-12-19', minutes: 600, weekday: 6 })
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } })
  fetchCurrentData.mockResolvedValue(current)
  fetchAvailableDates.mockResolvedValue({ dates: ['2026-12-14', '2026-12-17', '2026-12-19'] })
  fetchDateData.mockResolvedValue({ ...current, date: ['2026-12-17 10:00'], sport: [70] })
  fetchHistoricalData.mockResolvedValue({ date_stat: [] })
})
afterEach(() => { cleanup(); client.clear() })

function mount(children) {
  const tree = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter><ThemeProvider>{children()}</ThemeProvider></MemoryRouter>
    </QueryClientProvider>
  )
  const view = render(tree())
  return () => view.rerender(tree())
}

it('marks a measurement stale only after minute 20 and updates automatically after five minutes', async ({ onTestFinished }) => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  onTestFinished(() => { vi.useRealTimers() })
  clock.minutes = 620
  const rerender = mount(() => <><CurrentStatus /><FacilityGrid /></>)
  expect(await screen.findByText('Pomiar 20 min temu')).toBeInTheDocument()
  clock.minutes = 621
  rerender()
  expect(screen.getByText('Dane nieaktualne · 19.12.2026 10:00')).toBeInTheDocument()
  fetchCurrentData.mockResolvedValue({ ...current, lastdate: '19.12.2026 10:15', date: ['2026-12-19 10:15'] })
  expect(screen.queryByRole('button', { name: 'Odśwież pomiary' })).not.toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
  expect(await screen.findByText('Pomiar 6 min temu')).toBeInTheDocument()
  expect(fetchCurrentData).toHaveBeenCalledTimes(2)
})

it('shows neither a misleading total nor a negative reading when one measurement is missing', async () => {
  fetchCurrentData.mockResolvedValue({ ...current, lastfamily: -1, family_percent: -1 })
  mount(() => <><CurrentStatus showTotal /><FacilityGrid /></>)
  expect(await screen.findByText(/Niepełne pomiary/)).toBeInTheDocument()
  expect(screen.queryByText(/Łącznie w obiektach/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Pływalnia Rodzinna' })).toHaveAccessibleDescription(/Brak pomiaru/)
  expect(screen.getByRole('link', { name: 'Lodowisko' })).toHaveAccessibleDescription(/0%/)
})

it('clips the ring but keeps the measured value above capacity and uses correct inflection', async () => {
  fetchCurrentData.mockResolvedValue({ ...current, lastsmall: 35, small_percent: 117 })
  mount(() => <><CurrentStatus showTotal /><FacilityGrid /></>)
  expect(await screen.findByText('Łącznie w obiektach 62 osoby')).toBeInTheDocument()
  const card = screen.getByRole('link', { name: 'Pływalnia Kameralna' }).closest('article')
  expect(card).toHaveTextContent('117%')
  expect(card.querySelector('[stroke-dasharray]')).toHaveAttribute('stroke-dasharray', '100, 100')
})

it('starts a new Warsaw day without presenting yesterday as today, even with a warm cache', async () => {
  const rerender = mount(() => <><CurrentStatus showTotal /><TodayChart /><HistoricalChart /></>)
  expect(await screen.findByText('Łącznie w obiektach 30 osób')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sobota' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Sobota' })).toHaveTextContent('Sobota')
  Object.assign(clock, { day: '2026-12-20', minutes: 0, weekday: 0 })
  fetchCurrentData.mockResolvedValue({ date: [], session_id: 'second', lastdate: 'Brak danych' })
  rerender()
  expect(screen.getByLabelText('Wybierz datę')).toHaveValue(clock.day)
  expect(screen.getByRole('button', { name: 'Niedziela' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Łącznie w obiektach 30 osób')).not.toBeInTheDocument()
  expect(await screen.findByText('Brak danych z wybranego dnia.')).toBeInTheDocument()
  expect(fetchCurrentData).toHaveBeenCalledTimes(2)
  expect(fetchAvailableDates).toHaveBeenCalledTimes(2)
  expect(fetchDateData).not.toHaveBeenCalled()
})

it('keeps an explicit weekday and archived date across midnight', async () => {
  const rerender = mount(() => <><TodayChart /><HistoricalChart /></>)
  await screen.findByTestId('series')
  fireEvent.click(screen.getByRole('button', { name: 'Wtorek' }))
  fireEvent.change(screen.getByLabelText('Wybierz datę'), { target: { value: '2026-12-17' } })
  await waitFor(() => expect(screen.getByTestId('series')).toHaveTextContent('70'))
  Object.assign(clock, { day: '2026-12-20', minutes: 0, weekday: 0 })
  rerender()
  expect(screen.getByLabelText('Wybierz datę')).toHaveValue('2026-12-17')
  expect(screen.getByRole('button', { name: 'Wtorek' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Dzisiaj' }))
  expect(screen.getByLabelText('Wybierz datę')).toHaveValue(clock.day)
})

it('keeps chart unit selections independent and local to the existing data', async () => {
  fetchHistoricalData.mockResolvedValue({ date_stat: ['10:00'], small_stat: [15] })
  mount(() => <><TodayChart /><HistoricalChart /></>)
  await screen.findAllByTestId('series')
  const [day, week] = screen.getAllByRole('button', { name: '% pojemności' })
  fireEvent.click(day)
  expect(week).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(week)
  expect(fetchCurrentData).toHaveBeenCalledTimes(1)
  expect(fetchHistoricalData).toHaveBeenCalledTimes(1)
  expect(fetchAvailableDates).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Wtorek' }))
  await waitFor(() => expect(fetchHistoricalData).toHaveBeenCalledWith(1))
  expect(week).toHaveAttribute('aria-pressed', 'true')
  expect(day).toHaveAttribute('aria-pressed', 'true')
})

it('keeps a failed history refresh separate from an empty weekday and supports retry', async () => {
  fetchHistoricalData.mockRejectedValueOnce(new Error('Internal failure'))
  mount(() => <HistoricalChart />)
  const error = await screen.findByRole('alert')
  expect(error).not.toHaveTextContent('Internal failure')
  fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }))
  await screen.findByText('Brak danych historycznych dla tego dnia.')
  expect(fetchHistoricalData).toHaveBeenCalledTimes(2)
})

it('never offers an unlabelled stale total for an invalid timestamp', async () => {
  for (const lastdate of ['19.12.2026 09:60', 'nieznana', '18.12.2026 23:45']) {
    fetchCurrentData.mockResolvedValue({ ...current, lastdate })
    mount(() => <CurrentStatus showTotal />)
    await act(async () => { await client.invalidateQueries({ queryKey: ['current'] }) })
    expect(await screen.findByText('Dane niedostępne')).toBeInTheDocument()
    cleanup()
    client.clear()
  }
})
