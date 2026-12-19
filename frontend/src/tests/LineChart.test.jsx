import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import LineChart from '../components/LineChart.jsx'

vi.mock('react-apexcharts/core', () => ({
  default: ({ options, series }) => {
    if (!series) throw new Error('Chart unavailable')
    return <p>{options.chart.defaultLocale} · {options.chart.locales[0].options.days[1]}</p>
  },
}))

it('loads the Polish chart on demand and keeps a local recovery path on rendering failure', async () => {
  const { rerender } = render(<LineChart options={{ chart: {} }} series={[]} />)
  expect(await screen.findByText('pl · Poniedziałek')).toBeInTheDocument()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  try {
    rerender(<LineChart options={{ chart: {} }} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Dane możesz odczytać w tabeli')
    fireEvent.click(screen.getByRole('button', { name: 'Odśwież stronę' }))
    expect(reload).toHaveBeenCalledOnce()
  } finally {
    log.mockRestore()
    vi.unstubAllGlobals()
  }
})
