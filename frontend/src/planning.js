const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short',
})

export const timeLabel = minutes => [Math.floor(minutes / 60), minutes % 60]
  .map(part => String(part).padStart(2, '0')).join(':')

export function warsawNow(now = new Date()) {
  const [day, clock] = local.format(now).split(' ')
  const minutes = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
  return { day, minutes, weekday: new Date(day).getUTCDay() }
}

export function ageOf(lastdate, now) {
  if (typeof lastdate !== 'string' || !/^\d{2}\.\d{2}\.\d{4} ([01]\d|2[0-3]):[0-5]\d$/.test(lastdate)) return Infinity
  const [date, clock] = lastdate.split(' ')
  const day = date.split('.').reverse().join('-')
  if (day !== now.day) return Infinity
  const age = now.minutes - Number(clock.slice(0, 2)) * 60 - Number(clock.slice(3))
  return age < 0 ? Infinity : age
}

export const isCount = value => Number.isSafeInteger(value) && value >= 0

export function people(n) {
  const count = Math.abs(n)
  const few = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)
  return `${count} ${count === 1 ? 'osoba' : few ? 'osoby' : 'osób'}`
}

export function trend(pool, data) {
  const dates = data?.date
  const last = dates?.at(-1)
  if (!last) return null
  const target = new Date(Date.parse(last.replace(' ', 'T') + 'Z') - 1800000)
  if (!Number.isFinite(+target)) return null
  const index = dates.indexOf(target.toISOString().slice(0, 16).replace('T', ' '))
  const before = data[pool.id]?.[index]
  const after = data[pool.lastKey]
  if (!isCount(before) || !isCount(after)) return null
  const delta = after - before
  return delta ? `${delta > 0 ? '↗ +' : '↘ −'}${people(delta)} w 30 min` : 'Bez zmian od 30 min'
}

// Regular public swimming hours from the BOSiR facility descriptions.
export function hours(id, weekday) {
  if (id === 'ice') return []
  if (id === 'family' && weekday === 5) return [[375, 555], [600, 1290]]
  if (id === 'small') return [[375, weekday === 6 ? 1245 : 1305]]
  return [[id === 'sport' && weekday === 4 ? 420 : 375, 1290]]
}

// Bound the numbered lane list before constructing it from an external schedule.
const MAX_CALENDAR_TRACKS = 100

export function hasCalendar(calendar, day) {
  if (!calendar || calendar.day !== day || !Number.isInteger(calendar.tracks) ||
      calendar.tracks < 1 || calendar.tracks > MAX_CALENDAR_TRACKS ||
      !Array.isArray(calendar.events) || !calendar.events.length) return false
  return calendar.events.every(event => {
    if (!isCount(event?.from) || !isCount(event.to) || event.from >= event.to || event.to > 1440 ||
        (event.public !== undefined && typeof event.public !== 'boolean') ||
        (event.closed !== undefined && typeof event.closed !== 'boolean')) return false
    if (event.closed || (event.public && event.tracks === undefined)) return true
    return Array.isArray(event.tracks) && event.tracks.length > 0 && event.tracks.every(lane =>
      (typeof lane === 'string' || typeof lane === 'number') && /^[1-9]\d*$/.test(lane) && Number(lane) <= calendar.tracks)
  })
}

function stateAt(id, minute, calendar) {
  const active = calendar.events.filter(e => e.from <= minute && minute < e.to)
  if (active.some(e => e.closed)) return { label: 'Przerwa w grafiku' }
  if (!active.some(e => e.public)) {
    if (id === 'ice') return { label: 'Brak ślizgawki teraz' }
    if (calendar.holiday) return { label: 'Sprawdź grafik BOSiR' }
  }
  const reserved = new Set(active.filter(e => !e.public).flatMap(e => e.tracks).map(String))
  const tickets = new Set(active.filter(e => e.public).flatMap(e => e.tracks ?? []).map(String))
  const tracks = Array.from({ length: calendar.tracks }, (_, i) => String(i + 1))
    .filter(lane => (!tickets.size || tickets.has(lane)) && !reserved.has(lane))
  return tracks.length ? { open: true, free: tracks.length } : { label: 'Pełna rezerwacja' }
}

/** Keep adjacent periods open even when the number of unreserved lanes changes. */
function publicWindows(id, { day, weekday }, calendar) {
  if (!hasCalendar(calendar, day)) return []
  const ranges = id === 'ice' ? [[0, 1440]] : hours(id, weekday)
  const changes = [...new Set(calendar.events.flatMap(e => [e.from, e.to]))].sort((a, b) => a - b)
  const windows = []
  for (const [start, end] of ranges) {
    const times = [start, ...changes.filter(t => start < t && t < end), end]
    for (let i = 0; i < times.length - 1; i++) {
      const from = times[i]
      const to = times[i + 1]
      const state = stateAt(id, from, calendar)
      if (!state.open) continue
      if (windows.at(-1)?.end !== from) windows.push({ start: from })
      const window = windows.at(-1)
      window.end = to
    }
  }
  return windows
}

export function availability(id, now, calendar) {
  const { minutes, day, weekday } = now
  const ranges = hours(id, weekday)
  if (id !== 'ice' && !ranges.some(([a, b]) => a <= minutes && minutes < b)) {
    const next = ranges.find(([start]) => start > minutes)
    return { label: next ? `Zamknięte do ${timeLabel(next[0])}` : 'Zamknięte na dziś' }
  }
  if (!hasCalendar(calendar, day)) return { label: 'Sprawdź grafik BOSiR' }
  const windows = publicWindows(id, now, calendar)
  const current = windows.find(w => w.start <= minutes && minutes < w.end)
  if (!current) {
    const next = windows.find(w => w.start > minutes)
    if (id === 'ice' && next) return { label: `Ślizgawka od ${timeLabel(next.start)}` }
    return stateAt(id, minutes, calendar)
  }
  const { end } = current
  const { free } = stateAt(id, minutes, calendar)
  const soon = end - minutes <= 30
  const label = soon ? `Koniec za ${end - minutes} min` : `Otwarte do ${timeLabel(end)}`
  return { open: true, end, soon, free, label }
}
