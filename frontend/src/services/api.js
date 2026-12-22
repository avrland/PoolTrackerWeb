/**
 * Reads the CSRF token from the browser's csrftoken cookie.
 * Required for POST requests to Django endpoints.
 */
function getCsrfToken() {
  const name = 'csrftoken'
  const cookies = document.cookie.split(';')
  for (const cookie of cookies) {
    const [key, value] = cookie.trim().split('=')
    if (key === name) return decodeURIComponent(value)
  }
  return null
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

const REQUEST_TIMEOUT_MS = 12000

/** All dashboard GETs have a deadline. An HTTP failure keeps its status for session recovery. */
async function requestJson(path, { headers, signal } = {}) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const response = await fetch(`${BASE_URL}${path}`, {
    credentials: 'include',
    headers,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) {
    throw Object.assign(new Error('Nie udało się pobrać danych.'), { status: response.status })
  }
  return response.json()
}

/** Includes an opaque archive token bound to the current Django session. */
export const fetchCurrentData = () => requestJson('/api/current/')
export const fetchAvailableDates = () => requestJson('/api/available-dates/')
export const fetchWeather = () => requestJson('/api/weather/')
export const fetchTimetable = date => requestJson(date
  ? `/api/timetable/?${new URLSearchParams({ date })}`
  : '/api/timetable/')
export const fetchHeatmap = () => requestJson('/api/heatmap/')
export const fetchTypical = date => requestJson(`/api/typical/?${new URLSearchParams({ date })}`)

/** Weekdays are numbered from Monday (0) through Sunday (6). */
export const fetchHistoricalData = day => requestJson(`/update_chart/stats${day}`)

/** Request an ISO calendar date with the opaque token from /api/current/. */
export function fetchDateData(date, token, signal) {
  return requestJson(`/get_date_data/?${new URLSearchParams({ date })}`, {
    headers: { 'X-Session-Key': token },
    signal,
  })
}

/**
 * Sends a chat message to the chatbot endpoint.
 * @param {string} message - User message (max 500 chars)
 */
export async function sendChatMessage(message) {
  const trimmed = message.trim()
  if (!trimmed || trimmed.length > 500) {
    throw new Error('Wiadomość musi mieć od 1 do 500 znaków.')
  }
  const response = await fetch(`${BASE_URL}/chatbot/api/chat/`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': getCsrfToken() ?? '',
    },
    body: JSON.stringify({ message: trimmed }),
  })
  if (!response.ok) {
    throw new Error(`API error ${response.status}`)
  }
  return response.json()
}
