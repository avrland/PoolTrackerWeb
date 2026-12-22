import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import PoolOccupancyChart from '../components/PoolOccupancyChart.jsx'
import PoolDetails from '../pages/PoolDetails.jsx'
import { POOLS } from '../facilities.js'
import useCurrentData from '../hooks/useCurrentData.js'

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

const chart = vi.hoisted(() => vi.fn())
vi.mock('../components/LineChart.jsx', () => ({ default: (props) => {
  chart(props)
  return <div data-testid="pool-chart" />
} }))
vi.mock('../hooks/useCurrentData.js', () => ({ default: vi.fn() }))

const data = {
  lastsmall: 3, small_percent: 10,
  date: ['2026-09-26 08:00', '2026-09-26 08:05'],
  small: [0, 3], sport: [20, 25], family: [40, 45], ice: [60, 65],
}
const wrap = (ui) => <QueryClientProvider client={client}><ThemeProvider>{ui}</ThemeProvider></QueryClientProvider>
const latestChart = () => chart.mock.calls.at(-1)[0]

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  useCurrentData.mockReturnValue({ data, isLoading: false, isError: false, hasCurrentData: true })
})

describe('PoolOccupancyChart', () => {
  it.each(POOLS)('shows only measurements for $id', (pool) => {
    render(wrap(<PoolOccupancyChart pool={pool} data={data} />))
    expect(latestChart().series).toEqual([{ name: pool.label, data: [
      { x: '08:00', y: data[pool.id][0] }, { x: '08:05', y: data[pool.id][1] },
    ] }])
    expect(latestChart().options.yaxis.min).toBe(0)
    expect(latestChart().options.tooltip.y.formatter(25)).toBe('25 os.')
    expect(latestChart().options.tooltip.x.formatter(1, { dataPointIndex: 1 })).toBe('08:05')
  })

  it('compares matching times with a dashed mean and a counted sample', () => {
    const typical = { '08:05': { days: 4, people: 5 }, '08:00': { days: 1, people: 8 } }
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={data} selectDate={vi.fn()} typical={typical} />))
    fireEvent.click(screen.getByLabelText('Pokaż typową zajętość'))
    expect(latestChart().series[1].data.map(p => p.y)).toEqual([null, 5])
    expect(latestChart().options.stroke.dashArray).toEqual([0, 6])
    expect(screen.getByText(/2 osoby mniej niż zwykle · próba z 4 dni/)).toBeInTheDocument()
  })

  it('replaces the series when the selected pool changes', () => {
    const { rerender } = render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={data} />))
    rerender(wrap(<PoolOccupancyChart pool={POOLS[1]} data={data} />))
    expect(latestChart().series[0].name).toBe(POOLS[1].label)
    expect(latestChart().series[0].data.map(({ y }) => y)).toEqual(data.sport)
  })

  it.each([undefined, { date: [], small: [] }, { ...data, small: [] }, { ...data, small: [null, null] }])('shows an empty state for missing measurements', (emptyData) => {
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={emptyData} />))
    expect(screen.getByText('Brak danych z bieżącego dnia.')).toBeInTheDocument()
    expect(chart).not.toHaveBeenCalled()
  })

  it('displays a marker for a single measurement, including zero', () => {
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={{ date: [data.date[0]], small: [0] }} />))
    expect(latestChart().options.markers.size).toBeGreaterThan(0)
    expect(latestChart().series[0].data[0].y).toBe(0)
  })

  it('marks separate observations even when every connecting segment is missing', () => {
    const isolated = { date: ['2026-09-26 08:00', '2026-09-26 08:30'], small: [0, 7] }
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={isolated} />))
    expect(latestChart().series[0].data.map(point => point.y)).toEqual([0, null, 7])
    expect(latestChart().options.markers.size).toBeGreaterThan(0)
  })

  it('keeps cached measurements visible after a refresh error', () => {
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={data} isError />))
    expect(screen.getByTestId('pool-chart')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Dane nieaktualne')
  })

  it.each(['light', 'dark'])('uses the %s tooltip theme', (theme) => {
    localStorage.setItem('theme', theme)
    render(wrap(<PoolOccupancyChart pool={POOLS[0]} data={data} />))
    expect(latestChart().options.tooltip.theme).toBe(theme)
  })
})

describe('PoolDetails chart placement', () => {
  function renderDetails() {
    return render(wrap(<MemoryRouter initialEntries={['/pool/small']}>
      <Routes><Route path="/pool/:id" element={<PoolDetails />} /></Routes>
    </MemoryRouter>))
  }

  it('shows current occupancy before the daily chart', () => {
    renderDetails()
    const section = screen.getByRole('region', { name: 'Dzisiejsze obłożenie: Pływalnia Kameralna' })
    const map = screen.getByRole('region', { name: 'Typowe obłożenie' })
    expect(screen.queryByText('Zaplanuj wizytę')).not.toBeInTheDocument()
    expect(screen.getByText('Aktualne obłożenie').compareDocumentPosition(map))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(map.compareDocumentPosition(section))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('does not claim live occupancy or opening status without measurements', () => {
    useCurrentData.mockReturnValue({ data: { date: [] }, hasCurrentData: false })
    renderDetails()
    expect(screen.queryByText('Obiekt otwarty')).not.toBeInTheDocument()
    expect(screen.queryByText('Aktualne obłożenie')).not.toBeInTheDocument()
    expect(screen.getByText('Godziny otwarcia')).toBeInTheDocument()
  })

  it('keeps the object selector available while measurements load', () => {
    useCurrentData.mockReturnValue({ isLoading: true })
    renderDetails()
    expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(screen.getByRole('navigation')).toHaveTextContent('Sportowa')
    expect(screen.getByText('Godziny otwarcia')).toBeInTheDocument()
  })

  it('does not present missing or invalid values in the navigation or summary', () => {
    useCurrentData.mockReturnValue({
      hasCurrentData: true, status: 'live', data: { ...data, lastsmall: -1, small_percent: -3 },
    })
    renderDetails()
    expect(screen.getByRole('navigation')).not.toHaveTextContent('-3%')
    expect(screen.queryByText('Aktualne obłożenie')).not.toBeInTheDocument()
  })

  it('labels stale occupancy and keeps old percentages out of the navigation', () => {
    useCurrentData.mockReturnValue({ data, hasCurrentData: true, status: 'stale', freshness: 'Pomiar z 8:05' })
    renderDetails()
    expect(screen.getByRole('navigation')).not.toHaveTextContent('10%')
    expect(screen.getByText('Ostatnie obłożenie')).toBeInTheDocument()
    expect(screen.getByText('Pomiar z 8:05')).toBeInTheDocument()
  })
})
