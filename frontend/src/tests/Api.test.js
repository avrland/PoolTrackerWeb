import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchAvailableDates, fetchCurrentData, fetchHeatmap, fetchDateData, fetchHistoricalData,
  fetchTimetable, fetchTypical, fetchWeather } from '../services/api.js'

beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
afterEach(() => vi.unstubAllGlobals())

it('uses an opaque request header, sends cookies and keeps session proof out of URLs', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ date: [] }) })
  expect(await fetchDateData('2026-12-05', 'private-token')).toEqual({ date: [] })
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe('/get_date_data/?date=2026-12-05')
  expect(options.credentials).toBe('include')
  expect(options.headers['X-Session-Key']).toBe('private-token')
  expect(options.signal).toBeDefined()
})

it.each([fetchHeatmap, fetchCurrentData, fetchAvailableDates, fetchWeather, fetchTimetable,
  () => fetchHistoricalData(6), () => fetchTypical('2026-12-19'), () => fetchDateData('2026-12-15', 'proof')])
('carries the HTTP status for recovery without exposing server content', async fn => {
  fetch.mockResolvedValue({ ok: false, status: 403, json: vi.fn() })
  await expect(fn()).rejects.toMatchObject({ status: 403, message: 'Nie udało się pobrać danych.' })
})

it('supports cancellation of obsolete date queries', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ date: [] }) })
  const controller = new AbortController()
  await fetchDateData('2026-12-15', 'proof', controller.signal)
  controller.abort()
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
})

it('fetches the selected public day and its baseline independently of the session', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({}) })
  await fetchTimetable('2027-01-01')
  await fetchTypical('2027-01-01')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/timetable/?date=2027-01-01', '/api/typical/?date=2027-01-01',
  ])
})
