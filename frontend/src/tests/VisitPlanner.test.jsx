import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import PoolDetails from '../pages/PoolDetails.jsx'
import { fetchTypical, fetchTimetable, fetchDateData } from '../services/api.js'
import { timeLabel } from '../planning.js'

const today = '2026-12-31'
const tomorrow = '2027-01-01'
const calendar = { tracks: 6, day: today, events: [{ from: 600, to: 690, tracks: ['1','2'] }] }
const planning = { now: { day: today, minutes: 605, weekday: 4 }, calendars: { sport: calendar }, refetchCalendar: vi.fn() }
const samples = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [
  timeLabel(600 + 15 * i), { people: 24, days: 4 },
]))
const nextDay = {
  sport: { day: tomorrow, holiday: true, tracks: 6, events: [
    { from: 660, to: 720, public: true, tracks: ['1','2','3','4','5','6'] },
  ] },
}
vi.mock('../services/api.js', () => ({
  fetchCurrentData: vi.fn(async () => ({ date: [], session_id: 'proof' })),
  fetchAvailableDates: vi.fn(async () => ({ dates: [today] })),
  fetchTimetable: vi.fn(), fetchTypical: vi.fn(), fetchDateData: vi.fn(),
}))
vi.mock('../contexts/Planning.jsx', () => ({ usePlanning: () => planning }))

let client
beforeEach(() => {
  vi.clearAllMocks()
  planning.calendars = { sport: calendar }
  client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity } } })
  fetchTypical.mockResolvedValue({ sport: samples })
  fetchTimetable.mockResolvedValue(nextDay)
})
afterEach(() => { cleanup(); client.clear() })

function mount(id = 'sport') {
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pool/' + id]}>
          <Routes><Route path="/pool/:id" element={<PoolDetails />} /></Routes>
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

it('offers seven calendar dates, reuses today and adjusts visit length without new requests', async () => {
  mount()
  const select = screen.getByLabelText('Dzień wizyty')
  expect(Array.from(select.options, o => o.value)).toEqual([
    today, tomorrow, '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06',
  ])
  expect(select).toHaveValue(today)
  expect(await screen.findByText('10:15–11:15')).toBeInTheDocument()
  expect(screen.getByText(/Bez rezerwacji teraz/)).toHaveTextContent('4 z 6')
  fireEvent.click(screen.getByRole('button', { name: '90 min' }))
  expect(screen.getByText('10:15–11:45')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '90 min' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchTypical).toHaveBeenCalledTimes(1)
  expect(fetchTimetable).not.toHaveBeenCalled()
})

it('keeps the archive independent, honors a holiday schedule and reuses both days', async () => {
  mount()
  await screen.findByText('10:15–11:15')
  const select = screen.getByLabelText('Dzień wizyty')
  fireEvent.change(select, { target: { value: tomorrow } })
  expect(await screen.findByText('11:00–12:00', { selector: 'strong' })).toBeInTheDocument()
  expect(screen.getByLabelText('Wybierz datę')).toHaveValue(today)
  expect(fetchTimetable).toHaveBeenCalledWith(tomorrow)
  expect(fetchTypical).toHaveBeenCalledWith(tomorrow)
  expect(fetchDateData).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '90 min' }))
  expect(screen.getByText(/Brak ciągłego przedziału/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '45 min' }))
  expect(screen.getByText('11:00–11:45')).toBeInTheDocument()
  fireEvent.change(select, { target: { value: today } })
  expect(screen.getByText('10:15–11:00')).toBeInTheDocument()
  fireEvent.change(select, { target: { value: tomorrow } })
  expect(fetchTypical).toHaveBeenCalledTimes(2)
  expect(fetchTimetable).toHaveBeenCalledTimes(1)
})

it('keeps upcoming public hours accessible when averages are unavailable', async () => {
  fetchTypical.mockRejectedValue(new Error('unavailable'))
  planning.calendars.ice = { day: today, tracks: 1, events: [
    { from: 660, to: 750, public: true }, { from: 750, to: 780, closed: true },
    { from: 780, to: 870, public: true },
  ] }
  mount('ice')
  const retry = await screen.findByRole('button', { name: 'Ponów pobieranie średnich' })
  expect(screen.getByText(/Godziny ślizgawek/)).toBeInTheDocument()
  expect(screen.getByText(/11:00–12:30/)).toBeInTheDocument()
  expect(screen.queryByText(/Bez rezerwacji/)).not.toBeInTheDocument()
  fetchTypical.mockResolvedValue({ ice: samples })
  fireEvent.click(retry)
  await waitFor(() => expect(screen.queryByText('Ponów pobieranie średnich')).not.toBeInTheDocument())
  expect(screen.getByText('11:00–12:00')).toBeInTheDocument()
})

it('shows hours without percentages when only one day was sampled', async () => {
  fetchTypical.mockResolvedValue({ sport: Object.fromEntries(Object.keys(samples).map(time =>
    [time, { people: 11, days: 1 }])) })
  mount()
  expect(await screen.findByText(/Za mało pomiarów/)).toBeInTheDocument()
  expect(screen.getByText('Godziny z dostępnymi torami')).toBeInTheDocument()
  expect(screen.queryByText(/Zwykle/)).not.toBeInTheDocument()
})

it('explains off-quarter windows without suggesting a visit across a closure', async () => {
  planning.calendars.ice = { day: today, tracks: 1, events: [
    { from: 665, to: 725, public: true },
  ] }
  fetchTypical.mockResolvedValue({ ice: samples })
  mount('ice')
  expect(await screen.findByText(/pełnym kwadransie/)).toBeInTheDocument()
  expect(screen.getByText('11:05–12:05')).toBeInTheDocument()
  expect(screen.queryByText(/Za mało pomiarów/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '45 min' }))
  expect(await screen.findByText('11:15–12:00')).toBeInTheDocument()
})

it('does not use yesterday’s calendar when the next day is unavailable and offers retry', async () => {
  fetchTimetable.mockResolvedValueOnce({ sport: null })
  mount()
  await screen.findByText('10:15–11:15')
  fireEvent.change(screen.getByLabelText('Dzień wizyty'), { target: { value: tomorrow } })
  const retry = await screen.findByRole('button', { name: 'Ponów pobieranie grafiku' })
  expect(screen.queryByText('10:15–11:15')).not.toBeInTheDocument()
  fireEvent.click(retry)
  expect(await screen.findByText('11:00–12:00', { selector: 'strong' })).toBeInTheDocument()
})
