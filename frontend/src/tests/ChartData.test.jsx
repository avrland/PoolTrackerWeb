import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { useQuery } from '@tanstack/react-query'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import TodayChart from '../components/TodayChart.jsx'
import HistoricalChart from '../components/HistoricalChart.jsx'
import PoolOccupancyChart from '../components/PoolOccupancyChart.jsx'
import { POOLS } from '../facilities.js'
import { dashboardOptions } from '../components/chartTheme.js'
import { dashboardSeries } from '../chartData.js'

vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn() }))
vi.mock('../contexts/Planning.jsx', () => ({
  usePlanning: () => ({ now: { day: '2026-12-19', minutes: 603, weekday: 6 } }),
}))
vi.mock('../components/LineChart.jsx', () => ({
  default: ({ series }) => <div data-testid="series">{JSON.stringify(series)}</div>,
}))

const daily = {
  date: ['2026-12-19 09:30', '2026-12-19 10:00'], lastdate: '19.12.2026 10:00',
  sport: [0, 27], family: [42, -1], small: [2, 6], ice: [null, 100],
}
const history = {
  date_stat: ['05:30', '09:30', '10:00'],
  sport_stat: [66, 0, 27], family_stat: [0, 13, 0], ice_stat: [null, 90, 100],
}

beforeEach(() => {
  useQuery.mockImplementation(({ queryKey }) => ({
    data: queryKey[0] === 'historical' ? history : queryKey[0] === 'available-dates' ? { dates: [] } : daily,
  }))
})

function mount(ui) {
  return render(<ThemeProvider>{ui}</ThemeProvider>)
}

it('distinguishes gaps from zero in dashboard markers and tooltips', () => {
  const { markers, tooltip } = dashboardOptions(['08:00', '08:15', '08:30'], 'light', 'Pomiary',
    [{ data: [0, null, 7] }])
  expect(markers.size).toBeGreaterThan(0)
  expect(tooltip.x.formatter(1, { dataPointIndex: 1 })).toBe('08:15')
  expect(tooltip.y.formatter(null)).toBe('Brak pomiaru')
  expect(tooltip.y.formatter(0)).toBe('0 os.')
})

it('thins only the phone axis labels while preserving every timestamp and tooltip', () => {
  const labels = Array.from({ length: 64 }, (_, index) =>
    new Date(Date.UTC(2026, 0, 1, 6, index * 15)).toISOString().slice(11, 16))
  for (const percent of [true, false]) {
    const options = dashboardOptions(labels, 'dark', 'Wykres dnia', [{ data: labels.map(() => 42) }], percent)
    const compact = options.responsive.find(item => item.breakpoint > 390)
    expect(compact.options.xaxis.tickAmount).toBeLessThan(options.xaxis.tickAmount)
    expect(options.xaxis.categories).toHaveLength(64)
    expect(options.tooltip.x.formatter(null, { dataPointIndex: 11 })).toBe('08:45')
  }
})

it('uses each capacity, applies the same rounding as Django and permits more than 100%', () => {
  const data = {
    date: ['2026-12-19 10:00', '2026-12-19 10:15', '2026-12-19 10:30'],
    sport: [60, 123, 9], family: [75, -1, 0], small: [15, 35, null], ice: [150, 30, 90],
  }
  const { series, categories } = dashboardSeries(data, { percent: true })
  expect(series.map(line => line.data)).toEqual([
    [50, 102, 8], [50, null, 0], [50, 117, null], [50, 10, 30],
  ])
  const options = dashboardOptions(categories, 'dark', 'Zajętość', series, true)
  expect(options.tooltip.y.formatter(0)).toBe('0%')
  expect(options.tooltip.y.formatter(null)).toBe('Brak pomiaru')
  expect(options.yaxis.labels.formatter(40)).toBe('40%')
  expect(options.yaxis.max).toBeGreaterThanOrEqual(117)
  expect(dashboardSeries(data).series[0].data).toEqual([60, 123, 9])
})

it.each([['today', <TodayChart />], ['weekday', <HistoricalChart />]])(
  'switches units in the %s chart, accessible table and CSV together', async (name, ui) => {
    const user = userEvent.setup()
    mount(ui)
    const percent = screen.getByRole('button', { name: '% pojemności' })
    const persons = screen.getByRole('button', { name: 'Osoby' })
    expect(persons).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Pokaż tabelę' }))
    percent.focus()
    await user.keyboard('{Enter}')
    expect(percent).toHaveAttribute('aria-pressed', 'true')
    expect(persons).toHaveAttribute('aria-pressed', 'false')
    const series = () => JSON.parse(screen.getByTestId('series').textContent)
    expect(series()[0].data).toEqual([0, null, 22])
    const table = within(screen.getByRole('table', { name: /% pojemności/ }))
    expect(table.getByRole('row', { name: /09:30/ })).toHaveTextContent(/0%/)
    expect(table.getByRole('row', { name: /09:45/ })).toHaveTextContent('Brak')
    const link = screen.getByRole('link', { name: 'Pobierz CSV' })
    expect(link.download).toMatch(/-procent\.csv$/)
    const csv = decodeURIComponent(link.href.split(',')[1])
    expect(csv).toContain('Godzina;Pływalnia Sportowa (%);Pływalnia Rodzinna (%)')
    expect(csv).toContain('09:45;;;;')
    expect(csv).toContain('10:00;22;')
    await user.click(persons)
    expect(series()[0].data).toEqual([0, null, 27])
    expect(link.download).not.toContain('-procent')
    expect(table.queryByText(/%/)).not.toBeInTheDocument()
  },
)

it.each([['today', <TodayChart />], ['weekday', <HistoricalChart />]])(
  'shows gaps, zero counts and keyboard-readable measurements for %s', async (name, ui) => {
    const user = userEvent.setup()
    mount(ui)
    const values = JSON.parse(screen.getByTestId('series').textContent)
    expect(values[0].data).toEqual([0, null, 27])
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /Pokaż tabelę/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    toggle.focus()
    await user.keyboard('{Enter}')
    const table = within(screen.getByRole('table'))
    expect(table.getByRole('columnheader', { name: 'Godzina' })).toBeInTheDocument()
    expect(table.getByRole('columnheader', { name: 'Pływalnia Sportowa' })).toBeInTheDocument()
    expect(table.queryByText('05:30')).not.toBeInTheDocument()
    const row = within(table.getByRole('row', { name: /09:30/ }))
    expect(row.getAllByRole('cell')[0]).toHaveTextContent(/^0$/)
    expect(table.getByRole('row', { name: /09:45/ })).toHaveTextContent('Brak')
    expect(table.getByRole('row', { name: /10:00/ })).toHaveTextContent('Brak')
    expect(table.queryByText('-1')).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard(' ')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  },
)

it('tracks the active comparison and missing observations in the facility table', () => {
  mount(<PoolOccupancyChart pool={POOLS[0]} data={daily} selectDate={vi.fn()}
    typical={{ '09:30': { days: 1, people: 1 }, '10:00': { days: 3, people: 4 } }} />)
  fireEvent.click(screen.getByRole('button', { name: /Pokaż tabelę/ }))
  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('columnheader')).toHaveLength(2)
  fireEvent.click(screen.getByLabelText('Pokaż typową zajętość'))
  expect(table.getByRole('columnheader', { name: 'Typowa zajętość' })).toBeInTheDocument()
  expect(table.getByRole('row', { name: /09:30/ })).toHaveTextContent('Brak')
  expect(within(table.getByRole('row', { name: /10:00/ })).getAllByRole('cell')
    .map(cell => cell.textContent)).toEqual(['6', '4'])
  expect(JSON.parse(screen.getByTestId('series').textContent)[0].data[1]).toEqual({ x: '09:45', y: null })
})

it('does not drop genuine non-quarter-hour points or connect across a missed slot', () => {
  const data = { date: ['2026-12-19 08:04', '2026-12-19 08:16', '2026-12-19 08:46'], small: [0, 3, 5] }
  mount(<PoolOccupancyChart pool={POOLS[0]} data={data} />)
  expect(JSON.parse(screen.getByTestId('series').textContent)[0].data).toEqual([
    { x: '08:04', y: 0 }, { x: '08:16', y: 3 }, { x: '08:30', y: null }, { x: '08:46', y: 5 },
  ])
})

it('matches delayed readings to their historical quarter while keeping the measured time', () => {
  const data = { date: ['2026-12-19 08:14', '2026-12-19 08:16'], small: [7, 5] }
  mount(<PoolOccupancyChart pool={POOLS[0]} data={data} selectDate={vi.fn()}
    typical={{ '08:00': { days: 3, people: 4 }, '08:15': { days: 5, people: 7 } }} />)
  fireEvent.click(screen.getByLabelText('Pokaż typową zajętość'))
  expect(JSON.parse(screen.getByTestId('series').textContent)[1].data).toEqual([
    { x: '08:14', y: 4 }, { x: '08:16', y: 7 },
  ])
  expect(screen.getByText(/08:16 · 2 osoby mniej niż zwykle · próba z 5 dni/)).toBeInTheDocument()
})

it('offers a local CSV with times in Warsaw, zero preserved and missing values left blank', () => {
  mount(<TodayChart />)
  fireEvent.click(screen.getByRole('button', { name: /Pokaż tabelę/ }))
  const link = screen.getByRole('link', { name: /Pobierz CSV/ })
  expect(link).toHaveAttribute('download', 'baseny-2026-12-19.csv')
  const csv = decodeURIComponent(link.getAttribute('href').split(',')[1])
  expect(csv).toContain('Godzina;Pływalnia Sportowa;Pływalnia Rodzinna;Pływalnia Kameralna;Lodowisko')
  expect(csv).toContain('09:30;0;42;2;')
  expect(csv).toContain('09:45;;;;')
  expect(csv).toContain('10:00;27;;6;100')
})

it('keeps charts and tables absent when there are no usable values', () => {
  useQuery.mockReturnValue({ data: { date: daily.date, lastdate: daily.lastdate, sport: [-2, null] } })
  mount(<TodayChart />)
  expect(screen.getByText('Brak danych z wybranego dnia.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Pokaż tabelę/ })).not.toBeInTheDocument()
  expect(screen.queryByTestId('series')).not.toBeInTheDocument()
})
