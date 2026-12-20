import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import CurrentStatus from '../components/CurrentStatus.jsx'
import FacilityGrid from '../components/FacilityGrid.jsx'
import HistoricalChart from '../components/HistoricalChart.jsx'
import WeatherCard from '../components/WeatherCard.jsx'
import { fetchCurrentData, fetchHistoricalData, fetchWeather } from '../services/api.js'

vi.mock('../services/api.js', () => ({
  fetchCurrentData: vi.fn(),
  fetchHistoricalData: vi.fn(),
  fetchWeather: vi.fn(),
}))
vi.mock('../components/LineChart.jsx', () => ({ default: ({ series }) => <div data-testid="apex-chart">{JSON.stringify(series)}</div> }))

vi.mock('../contexts/Planning.jsx', () => ({
  usePlanning: () => ({ now: { day: '2026-09-25', weekday: 5, minutes: 602 }, calendars: {} }),
}))

const CURRENT = {
  lastdate: '25.09.2026 10:00', session_id: 'session',
  lastsport: 12, lastfamily: 4, lastsmall: 1, lastice: 0,
  sport_percent: 12, family_percent: 3, small_percent: 3,
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

let client
function mount(children) {
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider><MemoryRouter>{children}</MemoryRouter></ThemeProvider>
    </QueryClientProvider>,
  )
}
function CurrentView() {
  return <><CurrentStatus showTotal /><CurrentStatus /><FacilityGrid /></>
}

beforeEach(() => {
  vi.resetAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } })
})
afterEach(() => { cleanup(); client.clear() })

describe('current data loading states', () => {
  it('shares the first request, shows four named placeholders, then real data', async () => {
    const request = deferred()
    fetchCurrentData.mockReturnValue(request.promise)
    mount(<CurrentView />)
    expect(screen.getAllByText('Ładowanie danych')).toHaveLength(2)
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4)
    expect(screen.getByRole('region', { name: 'Kafelki obiektów' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/Łącznie w obiektach/)).not.toBeInTheDocument()
    expect(screen.queryByText('LIVE')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(4)
    await act(async () => request.resolve(CURRENT))
    expect(await screen.findByText('Łącznie w obiektach 17 osób')).toBeInTheDocument()
    expect(screen.getByText('Pomiar 2 min temu')).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(4)
    expect(fetchCurrentData).toHaveBeenCalledTimes(1)
  })

  it('marks an old measurement stale even after a successful response', async () => {
    fetchCurrentData.mockResolvedValue({ ...CURRENT, lastdate: '25.09.2026 09:30' })
    mount(<CurrentView />)
    expect(await screen.findByText('Dane nieaktualne · 25.09.2026 09:30')).toBeInTheDocument()
    expect(screen.queryByText('Gdzie teraz popływać?')).not.toBeInTheDocument()
  })

  it('shows live rink occupancy and links to its statistics', async () => {
    fetchCurrentData.mockResolvedValue({ ...CURRENT, lastice: 210, ice_percent: 70 })
    mount(<CurrentView />)
    const rink = await screen.findByRole('link', { name: 'Lodowisko' })
    expect(rink).toHaveAttribute('href', '/pool/ice')
    await waitFor(() => expect(rink).toHaveAccessibleDescription(/210/))
    expect(rink).toHaveAccessibleDescription(/70%/)
    expect(rink).toHaveAccessibleDescription(/11 Listopada 28/)
    expect(rink).toHaveTextContent(/^Lodowisko$/)
    expect(screen.getByText('Łącznie w obiektach 227 osób')).toBeInTheDocument()
  })

  it('shows a real zero only after a valid response', async () => {
    fetchCurrentData.mockResolvedValue({ ...CURRENT, lastsport: 0, lastfamily: 0, lastsmall: 0 })
    mount(<CurrentView />)
    expect(await screen.findByText('Łącznie w obiektach 0 osób')).toBeInTheDocument()
    expect(screen.getByText('Pomiar 2 min temu')).toBeInTheDocument()
  })

  it.each([
    { lastdate: null },
    { ...CURRENT, lastdate: 'Brak danych z bieżącego dnia.', date: [] },
  ])('does not mark an empty response as live', async (response) => {
    fetchCurrentData.mockResolvedValue(response)
    mount(<CurrentView />)
    expect(await screen.findAllByText('Dane niedostępne')).toHaveLength(2)
    expect(screen.getAllByRole('link')).toHaveLength(4)
    expect(screen.getByText('Brak danych z bieżącego dnia.')).toBeInTheDocument()
    expect(screen.queryByText('LIVE')).not.toBeInTheDocument()
    expect(screen.queryByText(/Łącznie w obiektach/)).not.toBeInTheDocument()
  })

  it('offers a retry when the initial request fails', async () => {
    fetchCurrentData.mockRejectedValue(new Error('Offline'))
    mount(<CurrentView />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać pomiarów.')
    expect(screen.getAllByText('Dane niedostępne')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Spróbuj ponownie' })).toBeInTheDocument()
    expect(screen.queryByText(/Łącznie w obiektach/)).not.toBeInTheDocument()
  })

  it('keeps cached values while refreshing and marks them stale after failure, then recovers', async () => {
    client.setQueryData(['current', '2026-09-25'], CURRENT)
    const request = deferred()
    fetchCurrentData.mockReturnValueOnce(request.promise)
    mount(<CurrentView />)
    let refresh
    act(() => { refresh = client.invalidateQueries({ queryKey: ['current'] }) })
    expect(screen.getByText('Łącznie w obiektach 17 osób')).toBeInTheDocument()
    expect(screen.queryByText('Ładowanie zajętości obiektów')).not.toBeInTheDocument()
    await act(async () => { request.reject(new Error('Offline')); await refresh })
    expect(await screen.findByText('Ostatnio: 17 osób · Dane nieaktualne')).toBeInTheDocument()
    expect(screen.getByText('Dane nieaktualne · 25.09.2026 10:00')).toBeInTheDocument()
    expect(screen.queryByText('LIVE')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(4)
    fetchCurrentData.mockResolvedValue({ ...CURRENT, lastsport: 13 })
    await act(async () => { await client.invalidateQueries({ queryKey: ['current'] }) })
    expect(await screen.findByText('Łącznie w obiektach 18 osób')).toBeInTheDocument()
    expect(screen.getByText('Pomiar 2 min temu')).toBeInTheDocument()
  })
})

describe('weather and history', () => {
  it('replaces weather placeholders with values including zero', async () => {
    const request = deferred()
    fetchWeather.mockReturnValue(request.promise)
    mount(<WeatherCard />)
    expect(screen.getByRole('status')).toHaveTextContent('Ładowanie pogody')
    expect(screen.queryByText('--°C')).not.toBeInTheDocument()
    await act(async () => request.resolve({ temp: 0, feels_like: 0, humidity: 0, description: 'Bezchmurnie', icon: '01d' }))
    expect(await screen.findByText('0°C')).toBeInTheDocument()
    expect(screen.getByText(/Odc: 0°C/)).toHaveTextContent('Wilg: 0%')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows no weather data after an initial error', async () => {
    // This card intentionally retries once.
    client.setQueryDefaults(['weather'], { retryDelay: 0 })
    fetchWeather.mockRejectedValue(new Error('Offline'))
    mount(<WeatherCard />)
    expect(await screen.findByText('Brak danych')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('reserves history chart space during loading and after an empty response', async () => {
    const request = deferred()
    fetchHistoricalData.mockReturnValue(request.promise)
    mount(<HistoricalChart />)
    const chartArea = screen.getByRole('status', { name: 'Ładowanie wykresu' }).parentElement
    expect(chartArea).toHaveClass('h-[280px]')
    await act(async () => request.resolve({ date_stat: [] }))
    expect(await screen.findByText('Brak danych historycznych dla tego dnia.')).toBeInTheDocument()
    expect(chartArea).toHaveClass('h-[280px]')
    expect(screen.queryByTestId('apex-chart')).not.toBeInTheDocument()
  })

  it('labels delayed averages and stops polling once the snapshot catches up', async () => {
    const stats = { date_stat: ['08:00'], sport_stat: [1], family_stat: [2], small_stat: [3] }
    fetchHistoricalData.mockResolvedValueOnce({
      ...stats, period: { start: '2026-09-10', end: '2026-09-23' },
    }).mockResolvedValue({
      ...stats, period: { start: '2026-09-11', end: '2026-09-24' },
    })
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      mount(<HistoricalChart />)
      expect(await screen.findByText('10.09.2026 – 23.09.2026')).toBeInTheDocument()
      expect(screen.getByText('Dane nieaktualne')).toBeInTheDocument()
      fireEvent.click(screen.getByText('Pokaż tabelę'))
      expect(screen.getByRole('table')).toHaveAccessibleName(/10.09.2026 – 23.09.2026/)
      await act(async () => vi.advanceTimersByTimeAsync(300000))
      await waitFor(() => expect(screen.getByRole('table')).toHaveAccessibleName(/11.09.2026 – 24.09.2026/))
      expect(screen.queryByText('Dane nieaktualne')).not.toBeInTheDocument()
      await act(async () => vi.advanceTimersByTimeAsync(300000))
      expect(fetchHistoricalData).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('allows manual recovery when the snapshot has no reliable period', async () => {
    const stats = { date_stat: ['08:00'], sport_stat: [1], family_stat: [2], small_stat: [3] }
    fetchHistoricalData.mockResolvedValueOnce({ ...stats, period: null }).mockResolvedValue({
      ...stats, period: { start: '2026-09-11', end: '2026-09-24' },
    })
    mount(<HistoricalChart />)
    expect(await screen.findByText('Okres średnich nieznany')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Odśwież średnie' }))
    expect(await screen.findByText('11.09.2026 – 24.09.2026')).toBeInTheDocument()
    expect(screen.queryByText('Odśwież średnie')).not.toBeInTheDocument()
  })

  it('aligns rink averages with the visible hours', async () => {
    fetchHistoricalData.mockResolvedValue({
      date_stat: ['05:45', '06:00', '06:15'], ice_stat: [10, 0, 40],
      sport_stat: [1, 2, 3], family_stat: [2, 3, 4], small_stat: [3, 4, 5],
    })
    mount(<HistoricalChart />)
    const chart = await screen.findByTestId('apex-chart')
    expect(JSON.parse(chart.textContent)).toContainEqual({ name: 'Lodowisko', data: [0, 40] })
  })

  it('keeps historical data visible after a refresh error', async () => {
    fetchHistoricalData.mockResolvedValue({ date_stat: ['08:00'], sport_stat: [1], family_stat: [2], small_stat: [3] })
    mount(<HistoricalChart />)
    expect(await screen.findByTestId('apex-chart')).toBeInTheDocument()
    fetchHistoricalData.mockRejectedValue(new Error('Offline'))
    await act(async () => { await client.invalidateQueries({ queryKey: ['historical'] }) })
    await waitFor(() => expect(screen.getByText('Dane nieaktualne')).toBeInTheDocument())
    expect(screen.getByTestId('apex-chart')).toBeInTheDocument()
  })
})
