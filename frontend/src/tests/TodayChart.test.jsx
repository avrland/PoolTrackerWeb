import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import { render as rtlRender, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import TodayChart from '../components/TodayChart.jsx'

vi.mock('../contexts/Planning.jsx', () => ({
  usePlanning: () => ({ now: { day: '2026-05-06', weekday: 3, minutes: 603 } }),
}))

// Mock TanStack Query
vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
}))

// Mock ApexCharts to avoid canvas issues in test environment
vi.mock('../components/LineChart.jsx', () => ({
  default: ({ series }) => <div data-testid="apex-chart">{JSON.stringify(series)}</div>,
}))

import { useQuery } from '@tanstack/react-query'

const MOCK_DATA = {
  session_id: 'abc',
  date: ['2026-05-06 08:00', '2026-05-06 09:00', '2026-05-06 10:00'],
  sport: [5, 10, 15],
  family: [3, 6, 9],
  small: [1, 2, 3],
  ice: [0, 0, 0],
  lastdate: '06.05.2026 10:00',
}
const AVAILABLE_DATES = ['2026-05-01', '2026-05-02', '2026-05-06']

function mockUseQueryMap({
  current = { data: MOCK_DATA, isLoading: false, isError: false },
  date = { data: MOCK_DATA, isLoading: false, isError: false },
  available = { data: { dates: AVAILABLE_DATES }, isLoading: false, isError: false },
} = {}) {
  useQuery.mockImplementation(({ queryKey }) => {
    if (queryKey[0] === 'available-dates') return available
    if (queryKey[0] === 'date') return date
    return current
  })
}

describe('TodayChart', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Default: data loaded, today's view + available dates ready
    mockUseQueryMap()
  })

  it('uses the rink measurements for the displayed day, including zeros', () => {
    mockUseQueryMap({ date: { data: { ...MOCK_DATA, ice: [5, 0, 210] } } })
    render(<TodayChart />)
    const series = () => JSON.parse(screen.getByTestId('apex-chart').textContent)
    expect(series()).toContainEqual({ name: 'Lodowisko', data: [0, null, null, null, 0, null, null, null, 0] })
    fireEvent.change(screen.getByLabelText('Wybierz datę'), { target: { value: AVAILABLE_DATES[0] } })
    expect(series()).toContainEqual({ name: 'Lodowisko', data: [5, null, null, null, 0, null, null, null, 210] })
  })

  it('renders a date input with type="date"', () => {
    render(<TodayChart />)
    expect(document.querySelector('input[type="date"]')).toBeInTheDocument()
  })

  it('shows "Dzisiaj" as chart title by default', () => {
    render(<TodayChart />)
    expect(screen.getByText('Dzisiaj')).toBeInTheDocument()
  })

  it('hides the "Dzisiaj" button when today is selected (default)', () => {
    render(<TodayChart />)
    expect(screen.queryByRole('button', { name: /dzisiaj/i })).not.toBeInTheDocument()
  })

  it('shows the "Dzisiaj" button when a past date is selected', () => {
    render(<TodayChart />)
    const input = document.querySelector('input[type="date"]')
    fireEvent.change(input, { target: { value: AVAILABLE_DATES[0] } })
    expect(screen.getByRole('button', { name: /dzisiaj/i })).toBeInTheDocument()
  })

  it('clicking "Dzisiaj" button hides it again', () => {
    render(<TodayChart />)
    const input = document.querySelector('input[type="date"]')
    fireEvent.change(input, { target: { value: AVAILABLE_DATES[0] } })
    const btn = screen.getByRole('button', { name: /dzisiaj/i })
    fireEvent.change(input, { target: { value: '2026-05-03' } })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(btn)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /dzisiaj/i })).not.toBeInTheDocument()
  })

  it('shows "Brak danych z wybranego dnia." when API returns empty date array', () => {
    mockUseQueryMap({
      current: {
        data: { date: [], sport: [], family: [], small: [], ice: [] },
        isLoading: false,
        isError: false,
      },
    })
    render(<TodayChart />)
    expect(screen.getByText(/Brak danych z wybranego dnia/i)).toBeInTheDocument()
  })

  it('shows error message on query error', () => {
    mockUseQueryMap({
      current: { data: undefined, isLoading: false, isError: true },
    })
    render(<TodayChart />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows an accessible skeleton in the reserved chart area while loading', () => {
    mockUseQueryMap({
      current: { data: undefined, isLoading: true, isError: false },
    })
    render(<TodayChart />)
    expect(screen.getByRole('status', { name: 'Ładowanie wykresu' })).toBeInTheDocument()
    expect(screen.queryByTestId('apex-chart')).not.toBeInTheDocument()
    expect(screen.getByRole('status').parentElement).toHaveClass('h-[320px]')
  })

  it('keeps the chart visible when a background refresh fails', () => {
    mockUseQueryMap({ current: { data: MOCK_DATA, isLoading: false, isError: true } })
    render(<TodayChart />)
    expect(screen.getByTestId('apex-chart')).toBeInTheDocument()
    expect(screen.getByText('Dane nieaktualne')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('datepicker is enabled when sessionId is null', () => {
    mockUseQueryMap({ current: { data: { ...MOCK_DATA, session_id: null } } })
    render(<TodayChart />)
    const input = document.querySelector('input[type="date"]')
    expect(input).not.toBeDisabled()
  })

  it('shows warning when selected day is not available in DB', () => {
    render(<TodayChart />)
    const input = document.querySelector('input[type="date"]')
    fireEvent.change(input, { target: { value: '2026-05-03' } })
    expect(screen.getByText(/Brak danych z dnia 03\.05\.2026/i)).toBeInTheDocument()
  })
})

function render(ui) { return rtlRender(<ThemeProvider>{ui}</ThemeProvider>) }
