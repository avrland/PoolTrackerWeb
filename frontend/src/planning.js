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

export function bestPool(pools, data, states) {
  return pools.filter(p => p.id !== 'ice' && states[p.id]?.open && !states[p.id].soon &&
    isCount(data?.[p.lastKey]) && data[p.lastKey] < p.capacity)
    .sort((a, b) => data[a.lastKey] / a.capacity - data[b.lastKey] / b.capacity)[0]
}

export const VISIT_LENGTHS = [45, 60, 90]

const visitLabel = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
})

/** The input is already a Warsaw date. UTC calendar arithmetic avoids browser-zone shifts. */
export function visitDays(today) {
  const date = new Date(today)
  return Array.from({ length: 7 }, (_, index) => {
    const day = date.toISOString().slice(0, 10)
    const label = ['Dzisiaj', 'Jutro'][index] ?? visitLabel.format(date)
    const weekday = date.getUTCDay()
    date.setUTCDate(date.getUTCDate() + 1)
    return { day, label, weekday }
  })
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
  return tracks.length ? { open: true, free: tracks.length, tracks } : { label: 'Pełna rezerwacja' }
}

/** Continuous public windows, retaining lane changes inside each interval. */
export function publicWindows(id, { day, weekday }, calendar) {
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
      if (windows.at(-1)?.end !== from) windows.push({ start: from, segments: [] })
      const window = windows.at(-1)
      window.end = to
      const previous = window.segments.at(-1)
      if (previous && previous.tracks.join() === state.tracks.join()) previous.to = to
      else window.segments.push({ from, to, free: state.free, tracks: state.tracks })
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
  const { end, segments } = current
  const { free } = segments.find(s => s.from <= minutes && minutes < s.to)
  const soon = end - minutes <= 30
  const label = soon ? `Koniec za ${end - minutes} min` : `Otwarte do ${timeLabel(end)}`
  return { open: true, end, soon, free, label }
}

/** First quarter-hour at or after both opening and the requested time. */
export const firstVisitStart = (window, now) => Math.ceil(Math.max(now.minutes, window.start) / 15) * 15

function describeVisit(pool, window, typical, start, duration) {
  const end = start + duration
  const overlaps = window.segments.filter(s => s.from < end && s.to > start)
  const free = Math.min(...overlaps.map(s => s.free))
  const samples = Array.from({ length: duration / 15 }, (_, i) => typical?.[timeLabel(start + i * 15)])
  if (!samples.every(s => isCount(s?.days) && s.days >= 2 && isCount(s.people))) {
    return { start, end, free, pct: null, days: null }
  }
  const average = samples.reduce((sum, s) => sum + s.people, 0) / samples.length
  return { start, end, free, pct: average * 100 / pool.capacity, days: Math.min(...samples.map(s => s.days)) }
}

function roundedVisit(visit) {
  return { ...visit, pct: visit.pct == null ? null : Math.round(visit.pct) }
}

function lanePlan(window, start, end) {
  const periods = window.segments.filter(s => s.from < end && s.to > start)
    .map(s => ({ from: Math.max(start, s.from), to: Math.min(end, s.to), tracks: s.tracks }))
  const continuous = periods[0].tracks.filter(lane => periods.every(p => p.tracks.includes(lane)))
  return { continuous, periods }
}

/** Check one Warsaw quarter-hour start. Suggest a later start only if the full visit fits. */
export function visitAt(pool, when, calendar, typical, start, duration) {
  if (!VISIT_LENGTHS.includes(duration) || !isCount(start) || start % 15 !== 0 ||
      start < when.minutes || start + duration > 1440) return { status: 'invalid' }
  if (!hasCalendar(calendar, when.day)) return { status: 'unknown' }
  for (const window of publicWindows(pool.id, when, calendar)) {
    if (start >= window.start && start + duration <= window.end) {
      const visit = describeVisit(pool, window, typical, start, duration)
      const lanes = pool.id === 'ice' ? null : lanePlan(window, visit.start, visit.end)
      return { status: 'available', ...roundedVisit(visit), lanes }
    }
    const next = firstVisitStart(window, when)
    if (next > start && next + duration <= window.end) return { status: 'blocked', next }
  }
  return { status: 'blocked', next: null }
}

/** Rank whole visits by mean occupancy, keeping at most two non-overlapping options. */
export function quietHours(pool, now, calendar, typical, duration = 60) {
  if (!VISIT_LENGTHS.includes(duration) || !typical) return []
  const candidates = []
  for (const window of publicWindows(pool.id, now, calendar)) {
    const first = firstVisitStart(window, now)
    for (let start = first; start + duration <= window.end; start += 15) {
      const visit = describeVisit(pool, window, typical, start, duration)
      if (visit.pct !== null) candidates.push(visit)
    }
  }
  const choices = []
  for (const window of candidates.sort((a, b) => a.pct - b.pct || a.start - b.start)) {
    if (choices.every(other => Math.abs(window.start - other.start) >= duration)) choices.push(window)
    if (choices.length === 2) break
  }
  return choices.map(roundedVisit)
}
