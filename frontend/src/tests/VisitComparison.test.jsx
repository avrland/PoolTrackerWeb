import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App.jsx'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import { fetchTimetable, fetchTypical, fetchCurrentData } from '../services/api.js'
import { timeLabel } from '../planning.js'

const today = '2026-12-19'
const tomorrow = '2026-12-20'
const now = { day: today, minutes: 602, weekday: 6 }
const calendars = day => ({
  sport: { day, tracks: 6, events: [
    { from: 615, to: 635, tracks: ['1', '3'] },
    { from: 630, to: 660, tracks: ['1', '2'] },
  ] },
  small: { day, tracks: 4, events: [{ from: 636, to: 688, closed: true }] },
  family: { day, tracks: 6, events: [{ from: 660, to: 720, tracks: ['6'] }] },
})
const planning = { now, calendars: calendars(today), refetchCalendar: vi.fn() }
const sample = people => Object.fromEntries(Array.from({ length: 64 }, (_, i) =>
  [timeLabel(360 + 15 * i), { people, days: 4 }]))
const means = { small: sample(28), sport: sample(24), family: sample(60) }

vi.mock('../contexts/Planning.jsx', () => ({ usePlanning: () => planning }))
vi.mock('../services/api.js', () => ({
  fetchTimetable: vi.fn(), fetchTypical: vi.fn(), fetchCurrentData: vi.fn(),
  fetchAvailableDates: vi.fn(async () => ({ dates: [] })),
  fetchHistoricalData: vi.fn(async () => ({ date_stat: [] })),
  fetchWeather: vi.fn(async () => ({})),
}))
function Address() {
  const { pathname, search } = useLocation()
  return <span data-testid="address">{pathname}{search}</span>
}

let client
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  Object.assign(now, { day: today, minutes: 602, weekday: 6 })
  planning.calendars = calendars(today)
  client = new QueryClient({ defaultOptions: { queries: {
    retry: false, retryDelay: 0, staleTime: Infinity, gcTime: Infinity,
  } } })
  fetchCurrentData.mockResolvedValue({ date: [], session_id: 'private-proof' })
  fetchTimetable.mockImplementation(async day => calendars(day))
  fetchTypical.mockResolvedValue(means)
})
afterEach(() => {
  cleanup()
  client.clear()
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

function mount(path = '/') {
  const tree = () => (
    <QueryClientProvider client={client}>
      <ThemeProvider><MemoryRouter initialEntries={[path]}><Address /><App /></MemoryRouter></ThemeProvider>
    </QueryClientProvider>
  )
  const view = render(tree())
  return () => view.rerender(tree())
}

const toggle = () => screen.getByRole('button', { name: /Porównaj pływalnie/ })
const compare = () => within(screen.getByRole('region', { name: 'Porównanie pływalni' }))
const card = label => within(compare().getByRole('article', { name: label }))
const day = () => screen.getByLabelText('Dzień wizyty')
const time = () => screen.getByLabelText('Godzina wejścia')
const select = (control, value) => fireEvent.change(control, { target: { value } })
const path = () => screen.getByTestId('address').textContent
const at = '/?visit=2026-12-20&at=10%3A15&duration=60'

it('opens on demand by keyboard and checks three pools using the shared calendar', async () => {
  const user = userEvent.setup()
  mount()
  expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  expect(fetchTypical).not.toHaveBeenCalled()
  toggle().focus()
  await user.keyboard('{Enter}')
  expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  expect(day()).toHaveValue(today)
  expect(time()).toHaveValue('10:15')
  expect(compare().getAllByRole('article')).toHaveLength(3)
  const sport = card('Pływalnia Sportowa')
  expect(await sport.findByText(/Zwykle 20%/)).toBeInTheDocument()
  expect(sport.getByText(/3 z 6/)).toBeInTheDocument()
  expect(sport.getByText(/4 dni/)).toBeInTheDocument()
  expect(card('Pływalnia Kameralna').getByText(/Brak ciągłego przedziału/)).toBeInTheDocument()
  expect(card('Pływalnia Rodzinna').getByText(/Zwykle 40%/)).toBeInTheDocument()
  await user.click(card('Pływalnia Kameralna').getByRole('button', { name: /11:30/ }))
  expect(time()).toHaveValue('11:30')
  expect(card('Pływalnia Kameralna').getByText(/Zwykle 93%/)).toBeInTheDocument()
  fireEvent.click(compare().getByRole('button', { name: '90 min' }))
  expect(fetchTimetable).not.toHaveBeenCalled()
  expect(fetchTypical.mock.calls).toEqual([[today]])
  expect(fetchCurrentData).toHaveBeenCalledTimes(1)
  fireEvent.click(toggle())
  expect(path()).toBe('/')
  expect(screen.queryByLabelText('Godzina wejścia')).not.toBeInTheDocument()
})

it('passes the time to details and restores the exact comparison and focus on return', async () => {
  mount()
  fireEvent.click(toggle())
  select(day(), tomorrow)
  select(time(), '18:00')
  fireEvent.click(compare().getByRole('button', { name: '45 min' }))
  const link = await compare().findByRole('link', { name: 'Pływalnia Sportowa' })
  expect(link.getAttribute('href')).toContain('visit=' + tomorrow)
  expect(link.getAttribute('href')).not.toContain('private-proof')
  fireEvent.click(link)
  expect(day()).toHaveValue(tomorrow)
  expect(time()).toHaveValue('18:00')
  expect(screen.getByRole('button', { name: '45 min' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('18:00–18:45', { selector: 'strong' })).toBeInTheDocument()
  expect(screen.getByLabelText('Wybierz datę')).toHaveValue(today)
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Obiekty BOSiR' }))
    .getByRole('link', { name: /Rodzinna/ }))
  expect(time()).toHaveValue('18:00')
  expect(day()).toHaveValue(tomorrow)
  fireEvent.click(screen.getByRole('button', { name: 'Wszystkie obiekty' }))
  expect(day()).toHaveValue(tomorrow)
  expect(time()).toHaveValue('18:00')
  expect(compare().getByRole('link', { name: 'Pływalnia Sportowa' })).toHaveFocus()
  expect(fetchTimetable.mock.calls).toEqual([[tomorrow]])
  expect(fetchTypical).toHaveBeenCalledTimes(2)
})

it('preserves search controls without scrolling back up and offers a later slot in details', async () => {
  mount('/pool/small' + at.slice(1))
  expect(time()).toHaveValue('10:15')
  expect(await screen.findByText(/Brak ciągłego przedziału/)).toBeInTheDocument()
  window.scrollTo.mockClear()
  expect(screen.queryByRole('link', { name: /Pobierz .*kalendarza/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /11:30/ }))
  expect(time()).toHaveFocus()
  expect(await screen.findByText('11:30–12:30', { selector: 'strong' })).toBeInTheDocument()
  select(time(), '')
  expect(screen.queryByText('11:30–12:30', { selector: 'strong' })).not.toBeInTheDocument()
  expect(window.scrollTo).not.toHaveBeenCalled()
  expect(fetchTimetable.mock.calls).toEqual([[tomorrow]])
})

it('lets a user save a confirmed suggestion and copies only the public visit fields', async () => {
  const user = userEvent.setup()
  const copy = vi.spyOn(navigator.clipboard, 'writeText')
  mount('/pool/sport?unrelated=private-proof')
  const choose = (await screen.findAllByRole('button', { name: /Wybierz godzinę/ }))[0]
  expect(screen.queryByRole('link', { name: /Pobierz .*kalendarza/ })).not.toBeInTheDocument()
  await user.click(choose)
  expect(time()).toHaveFocus()
  const save = screen.getByRole('link', { name: /Pobierz .*kalendarza/ })
  expect(save.download).toBe('sport-2026-12-19-1015.ics')
  expect(decodeURIComponent(save.href)).not.toContain('private-proof')
  await user.click(screen.getByRole('button', { name: 'Kopiuj link do wizyty' }))
  expect(await screen.findByText('Skopiowano link.')).toBeInTheDocument()
  const url = new URL(copy.mock.calls[0][0])
  expect(url.origin).toBe(window.location.origin)
  expect(url.pathname).toBe('/pool/sport')
  expect(Object.fromEntries(url.searchParams)).toEqual({ visit: today, at: '10:15', duration: '60' })
  select(time(), '12:15')
  expect(screen.queryByText('Skopiowano link.')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Pobierz .*kalendarza/ }).download).toBe('sport-2026-12-19-1215.ics')
})

it('offers a selectable URL if clipboard access is denied and still saves visits without averages', async () => {
  const user = userEvent.setup()
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
  fetchTypical.mockRejectedValue(new Error('missing'))
  mount('/pool/sport' + at.slice(1))
  await user.click(await screen.findByRole('button', { name: 'Kopiuj link do wizyty' }))
  const manual = await screen.findByLabelText('Link do wizyty')
  expect(manual).toHaveFocus()
  expect(manual).toHaveAttribute('readonly')
  expect(new URL(manual.value).searchParams.get('visit')).toBe(tomorrow)
  expect(screen.getByRole('link', { name: /Pobierz .*kalendarza/ })).toBeInTheDocument()
})

it('withholds calendar actions for unavailable and expired schedules', async () => {
  fetchTimetable.mockResolvedValueOnce({ sport: null })
  mount('/pool/sport' + at.slice(1))
  await screen.findByText(/Brak potwierdzonego grafiku/)
  expect(screen.queryByRole('button', { name: 'Kopiuj link do wizyty' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Pobierz .*kalendarza/ })).not.toBeInTheDocument()
})

it('never turns a time without a date into a calendar entry for today', () => {
  mount('/pool/sport?at=10:15')
  expect(screen.getByText(/Wybierz nowy termin/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Pobierz .*kalendarza/ })).not.toBeInTheDocument()
})

it('distinguishes a paused averages request from too few observations and resumes online', async () => {
  onlineManager.setOnline(false)
  mount('/?visit=2026-12-19&at=10:15')
  expect(compare().getByRole('button', { name: /Ponów pobieranie średnich/ })).toBeInTheDocument()
  expect(compare().queryByText(/Za mało pomiarów/)).not.toBeInTheDocument()
  expect(fetchTypical).not.toHaveBeenCalled()
  onlineManager.setOnline(true)
  expect(await card('Pływalnia Sportowa').findByText('Zwykle 20%')).toBeInTheDocument()
})

it('never silently moves a dated link to today after midnight and lets the user reset it', async () => {
  const rerender = mount('/pool/sport?visit=2026-12-19&at=10:15')
  expect(await screen.findByRole('button', { name: 'Kopiuj link do wizyty' })).toBeInTheDocument()
  Object.assign(now, { day: tomorrow, minutes: 10, weekday: 0 })
  planning.calendars = calendars(tomorrow)
  rerender()
  expect(screen.queryByRole('button', { name: 'Kopiuj link do wizyty' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pokaż dzisiejsze propozycje' }))
  expect(time()).toHaveFocus()
  expect(time()).toHaveValue('')
  expect(day()).toHaveValue(tomorrow)
})

it('explains the difference between continuously unreserved lanes and a change of lanes', async () => {
  planning.calendars.sport = { day: today, tracks: 4, events: [
    { from: 605, to: 645, tracks: ['1', '2'] },
    { from: 645, to: 675, tracks: ['3', '4'] },
  ] }
  mount('/pool/sport?visit=2026-12-19&at=10:15')
  expect(await screen.findByText(/W trakcie wizyty trzeba zmienić tor/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('Numery torów w trakcie wizyty'))
  expect(screen.getByText('10:15–10:45').parentElement).toHaveTextContent('3, 4')
  expect(screen.getByText('10:45–11:15').parentElement).toHaveTextContent('1, 2')
  select(time(), '10:45')
  expect(screen.getByText(/Bez rezerwacji przez całą wizytę/)).toHaveTextContent('1, 2')
})

it('distinguishes missing data from a booking and can retry an individual source', async () => {
  fetchTimetable.mockResolvedValueOnce({ ...calendars(tomorrow), sport: null })
  fetchTypical.mockRejectedValueOnce(new Error('unavailable'))
  mount(at)
  expect(await screen.findByText(/Brak potwierdzonego grafiku/)).toBeInTheDocument()
  expect(card('Pływalnia Sportowa').queryByText(/Zwykle/)).not.toBeInTheDocument()
  expect(card('Pływalnia Rodzinna').getByText(/5 z 6/)).toBeInTheDocument()
  fireEvent.click(compare().getByRole('button', { name: /Ponów pobieranie średnich/ }))
  expect(await card('Pływalnia Rodzinna').findByText(/Zwykle 40%/)).toBeInTheDocument()
  fireEvent.click(compare().getByRole('button', { name: /Ponów pobieranie grafiku/ }))
  await waitFor(() => expect(card('Pływalnia Sportowa').getByText(/Zwykle 20%/)).toBeInTheDocument())
  expect(fetchTimetable).toHaveBeenCalledTimes(2)
  expect(fetchTypical).toHaveBeenCalledTimes(2)
})

it('opens tomorrow after closing and refuses to reuse an elapsed time', async () => {
  now.minutes = 1351
  const rerender = mount()
  fireEvent.click(toggle())
  expect(day()).toHaveValue(tomorrow)
  expect(time()).toHaveValue('06:15')
  await screen.findByText(/Zwykle 20%/)
  Object.assign(now, { day: tomorrow, minutes: 376, weekday: 0 })
  planning.calendars = calendars(tomorrow)
  rerender()
  expect(screen.queryByText(/Zwykle 20%/)).not.toBeInTheDocument()
  fireEvent.click(compare().getByRole('button', { name: /Sprawdź najbliższy termin/ }))
  expect(day()).toHaveValue(tomorrow)
  expect(time()).toHaveValue('06:30')
})

it.each(['visit=2026-12-18&at=08:00', 'visit=2026-12-40&at=09:00',
  'visit=2026-12-19&at=10:05', 'visit=2026-12-19&at=11:00&duration=0'])(
  'recovers from an invalid or expired comparison link without looking up %s', async query => {
    mount('/?' + query)
    expect(compare().getByText(/Wybierz nowy termin/)).toBeInTheDocument()
    expect(fetchTimetable).not.toHaveBeenCalled()
    expect(fetchTypical).not.toHaveBeenCalled()
    fireEvent.click(compare().getByRole('button', { name: /Sprawdź najbliższy termin/ }))
    expect(await screen.findByText(/Zwykle 20%/)).toBeInTheDocument()
  },
)
