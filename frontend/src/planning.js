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

export function availability(id, now, calendar) {
  const { minutes, day, weekday } = now
  const ranges = hours(id, weekday)
  const range = ranges.find(([a, b]) => a <= minutes && minutes < b)
  const next = ranges.find(([a]) => a > minutes)
  if (id !== 'ice' && !range) {
    return { label: next ? `Zamknięte do ${timeLabel(next[0])}` : 'Zamknięte na dziś' }
  }
  if (calendar?.day !== day) return { label: 'Sprawdź grafik BOSiR' }
  // Check every change of reservation, including those between quarter-hours.
  const reason = at => {
    const active = calendar.events.filter(e => e.from <= at && e.to > at)
    const ticket = active.some(e => e.public)
    if (active.some(e => e.closed)) return 'Przerwa w grafiku'
    if (id === 'ice' && !ticket) return 'Brak ślizgawki teraz'
    const reserved = new Set(active.filter(e => !e.public).flatMap(e => e.tracks))
    if (reserved.size >= calendar.tracks) return 'Pełna rezerwacja'
    if (!ticket && (!calendar.events.length || calendar.holiday)) return 'Sprawdź grafik BOSiR'
    return null
  }
  const label = reason(minutes)
  if (label) {
    const start = Math.min(...calendar.events.filter(e => e.public && e.from > minutes).map(e => e.from))
    return { label: id === 'ice' && Number.isFinite(start) ? `Ślizgawka od ${timeLabel(start)}` : label }
  }
  const changes = calendar.events.flatMap(e => [e.from, e.to])
  const end = Math.min(range?.[1] ?? 1440, ...changes.filter(t => t > minutes && reason(t)))
  const soon = end - minutes <= 30
  return { open: true, end, soon, label: soon ? `Koniec za ${end - minutes} min` : `Otwarte do ${timeLabel(end)}` }
}

export function bestPool(pools, data, states) {
  return pools.filter(p => p.id !== 'ice' && states[p.id]?.open && !states[p.id].soon &&
    isCount(data?.[p.lastKey]) && data[p.lastKey] < p.capacity)
    .sort((a, b) => data[a.lastKey] / a.capacity - data[b.lastKey] / b.capacity)[0]
}

export function quietHours(pool, now, calendar, typical) {
  const windows = []
  for (let start = Math.ceil(now.minutes / 15) * 15; start <= 1380; start += 15) {
    const slots = [0, 15, 30, 45].map(offset => start + offset)
    const samples = slots.map(t => typical?.[timeLabel(t)])
    if (!samples.every(s => s?.days >= 2)) continue
    const state = availability(pool.id, { ...now, minutes: start }, calendar)
    if (!state.open || state.end < start + 60) continue
    const pct = Math.round(samples.reduce((sum, s) => sum + s.people, 0) * 25 / pool.capacity)
    windows.push({ start, pct, days: Math.min(...samples.map(s => s.days)) })
  }
  const choices = []
  for (const window of windows.sort((a, b) => a.pct - b.pct)) {
    if (choices.every(other => Math.abs(window.start - other.start) >= 60)) choices.push(window)
    if (choices.length === 2) break
  }
  return choices
}
