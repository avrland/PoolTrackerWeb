import { expect, it } from 'vitest'
import { ageOf, availability, bestPool, hasCalendar, hours, quietHours, timeLabel, trend, visitAt, warsawNow } from '../planning.js'

const now = { day: '2026-12-19', minutes: 600, weekday: 6 }
const pool = { id: 'small', lastKey: 'lastsmall', capacity: 30 }
const calendar = { day: now.day, tracks: 4, events: [
  { from: 640, to: 750, tracks: ['1','2'] },
  { from: 640, to: 660, tracks: ['3','4'] },
] }

it('uses Warsaw local dates even around midnight and in summer', () => {
  expect(warsawNow(new Date('2026-06-01T22:05:00Z'))).toEqual({day:'2026-06-02', weekday:2, minutes:5})
  expect(ageOf('19.12.2026 09:45', now)).toBe(15)
  expect(ageOf('18.12.2026 10:00', now)).toBe(Infinity)
  expect(ageOf('19.12.2026 10:15', now)).toBe(Infinity)
})

it('accounts for short Saturdays, Thursday opening and the Friday break', () => {
  expect(hours('small', 6)[0][1]).toBe(1245)
  expect(hours('sport', 4)[0][0]).toBe(420)
  expect(availability('family', {...now, weekday:5, minutes:560}, calendar).open).toBeFalsy()
})

it('combines reservations and stops an available interval at the first fully booked minute', () => {
  expect(availability('small', now, calendar).end).toBe(640)
  expect(availability('small', {...now, minutes:640}, calendar).open).toBeFalsy()
  expect(availability('small', {...now, minutes:660}, calendar).open).toBe(true)
  expect(availability('small', now, {...calendar, holiday:true}).open).toBeFalsy()
  expect(availability('small', now).open).toBeFalsy()
})

it('requires explicit public skating and respects the session end', () => {
  expect(availability('ice', now, calendar).open).toBeFalsy()
  const skating = {...calendar, events:[{from:590, to:620, public:true}]}
  expect(availability('ice', now, skating)).toMatchObject({open:true, soon:true, end:620})
})

it('ranks by capacity and excludes ice, unavailable pools and imminent closing', () => {
  const pools = [pool, {id:'sport',lastKey:'lastsport',capacity:120}, {id:'ice',lastKey:'lastice',capacity:300}]
  const data = {lastsmall:9, lastsport:24, lastice:0}
  const states = {small:{open:true}, sport:{open:true}, ice:{open:true}}
  expect(bestPool(pools, data, states).id).toBe('sport')
  states.sport.soon = true
  expect(bestPool(pools, data, states).id).toBe('small')
  expect(bestPool(pools, {}, states)).toBeUndefined()
})

it('uses an exact 30-minute measurement and never invents missing readings', () => {
  const data = {date:['2026-12-19 09:30','2026-12-19 10:00'], small:[0,2], lastsmall:2}
  expect(trend(pool, data)).toBe('↗ +2 osoby w 30 min')
  expect(trend(pool, {...data, small:[null,2]})).toBeNull()
})

it('selects disjoint full hours with enough observations, excluding mid-slot closures', () => {
  const typical = Object.fromEntries(Array.from({length:12}, (_,i) => [timeLabel(600+i*15), {days:3,people:6}]))
  expect(quietHours(pool, now, calendar, typical).map(x=>x.start)).toEqual([660,720])
  typical['11:15'].days = 1
  expect(quietHours(pool, now, calendar, typical)).toHaveLength(1)
})

describe('visit planning', () => {
  const typical = Object.fromEntries(Array.from({ length: 16 }, (_, i) =>
    [timeLabel(600 + i * 15), { days: 4, people: i < 4 ? 6 : 15 }]))
  const day = { ...calendar, events: [
    { from: 620, to: 650, tracks: ['1', '2'] },
    { from: 630, to: 675, tracks: ['2', '3'] },
    { from: 700, to: 705, closed: true, tracks: [] },
  ] }

  it('reports the unique free lanes now and the minimum throughout a visit', () => {
    expect(availability('small', { ...now, minutes: 630 }, day)).toMatchObject({ free: 1, end: 700 })
    expect(quietHours(pool, now, day, typical, 60)[0]).toMatchObject({
      start: 600, end: 660, free: 1, pct: 20, days: 4,
    })
  })

  it('checks a chosen interval against every change, including unaligned breaks', () => {
    expect(visitAt(pool, now, day, typical, 600, 60)).toMatchObject({
      status: 'available', start: 600, end: 660, free: 1, pct: 20, days: 4,
    })
    expect(visitAt(pool, now, day, typical, 615, 90)).toEqual({ status: 'blocked', next: 705 })
    expect(visitAt(pool, now, day, typical, 705, 45)).toMatchObject({ status: 'available', free: 4 })
    expect(visitAt(pool, now, day, typical, 1230, 60)).toEqual({ status: 'blocked', next: null })
  })

  it('keeps lane counts without an adequate sample, but never guesses occupancy', () => {
    for (const data of [null, {}, { ...typical, '10:30': { days: 1, people: 8 } },
      { ...typical, '10:15': { days: 2, people: -1 } }]) {
      expect(visitAt(pool, now, day, data, 600, 45))
        .toMatchObject({ status: 'available', free: 1, pct: null, days: null })
    }
    const zeros = Object.fromEntries(Object.keys(typical).map(t => [t, { days: 3, people: 0 }]))
    expect(visitAt(pool, now, day, zeros, 600, 60)).toMatchObject({ pct: 0, days: 3 })
  })

  it('rejects stale calendars, past times and malformed requests', () => {
    for (const cal of [null, { ...day, day: '2026-12-18' }, { ...day, events: [] }]) {
      expect(visitAt(pool, now, cal, typical, 600, 60)).toEqual({ status: 'unknown' })
    }
    for (const [start, duration] of [[585, 60], [601, 45], [600, 25], [1440, 60], [null, 45]]) {
      expect(visitAt(pool, now, day, typical, start, duration)).toEqual({ status: 'invalid' })
    }
  })

  it('does not create a list of free lanes from incomplete or inconsistent schedules', () => {
    expect(hasCalendar({ ...day, tracks: 9999999 }, now.day)).toBe(false)
    for (const event of [null, {}, { from: 720, to: 710, tracks: ['1'] }, { from: 600, to: 690, tracks: ['5'] },
      { from: 600, to: 690, tracks: '1,2' }, { from: 515, to: 1520, tracks: ['1'] },
      { from: 610, to: 660 }, { from: 450, to: 540, tracks: ['0'] },
      { from: 615, to: 690, public: 'false', tracks: ['1'] }, { from: 615, to: 690, tracks: [[1]] }]) {
      const broken = { ...day, events: [day.events[0], event] }
      expect(visitAt(pool, now, broken, typical, 600, 45)).toEqual({ status: 'unknown' })
    }
  })

  it('finds a later complete interval after overlapping bookings without relying on averages', () => {
    const restricted = { ...day, events: [
      { from: 600, to: 631, tracks: ['1','2','3','4'] },
      { from: 666, to: 714, tracks: ['1','2','3','4'] },
    ] }
    expect(visitAt(pool, now, restricted, null, 600, 45)).toEqual({ status: 'blocked', next: 720 })
  })

  it('does not cross a Friday break and checks the exact end of skating', () => {
    const morning = { ...now, minutes: 480, weekday: 5 }
    expect(visitAt({ id: 'family' }, morning, day, null, 510, 60)).toEqual({ status: 'blocked', next: 600 })
    const rink = { ...calendar, tracks: 1, events: [{ from: 615, to: 675, public: true }] }
    expect(visitAt({ id: 'ice' }, now, rink, null, 615, 60)).toMatchObject({ status: 'available' })
    expect(visitAt({ id: 'ice' }, now, rink, null, 630, 60)).toEqual({ status: 'blocked', next: null })
  })

  it('counts only the lanes listed for ticketed entry and still subtracts overlapping reservations', () => {
    const ticket = { ...calendar, events: [
      { from: 600, to: 750, public: true, tracks: ['4'] },
      { from: 630, to: 690, public: true, tracks: ['3', '4'] },
      { from: 640, to: 650, tracks: ['4'] },
      { from: 720, to: 750, tracks: ['4'] },
    ] }
    expect(availability('small', now, ticket)).toMatchObject({ free: 1, end: 720 })
    expect(availability('small', { ...now, minutes: 630 }, ticket)).toMatchObject({ free: 2 })
    expect(availability('small', { ...now, minutes: 720 }, ticket).open).toBeFalsy()
    expect(quietHours(pool, now, ticket, typical)[0].free).toBe(1)
    expect(visitAt(pool, now, ticket, typical, 600, 60)).toMatchObject({
      status: 'available', free: 1, lanes: {
        continuous: [],
        periods: [
          { from: 600, to: 630, tracks: ['4'] }, { from: 630, to: 640, tracks: ['3', '4'] },
          { from: 640, to: 650, tracks: ['3'] }, { from: 650, to: 660, tracks: ['3', '4'] },
        ],
      },
    })
  })

  it('clips lane changes to the visit and merges adjacent identical allocations', () => {
    const bookings = { ...calendar, events: [
      { from: 550, to: 640, tracks: ['1', '3'] },
      { from: 610, to: 620, tracks: ['3'] },
      { from: 640, to: 675, tracks: ['1', '2'] },
      { from: 660, to: 680, tracks: ['4'] },
    ] }
    expect(visitAt(pool, now, bookings, typical, 600, 60).lanes).toEqual({
      continuous: ['4'],
      periods: [
        { from: 600, to: 640, tracks: ['2', '4'] },
        { from: 640, to: 660, tracks: ['3', '4'] },
      ],
    })
  })

  it('adapts to 45 and 90 minute visits without crossing a brief closure', () => {
    const short = quietHours(pool, now, day, typical, 45)
    const long = quietHours(pool, now, day, typical, 90)
    expect(short.map(w => [w.start, w.end])).toEqual([[600, 645], [645, 690]])
    expect(long.map(w => [w.start, w.end])).toEqual([[600, 690], [705, 795]])
    expect(quietHours(pool, now, day, typical, 0)).toEqual([])
  })

  it('ranks by the actual average even when rounded percentages look identical', () => {
    const rink = { id: 'ice', capacity: 300 }
    const sessions = { day: now.day, tracks: 1, events: [
      { from: 600, to: 660, public: true }, { from: 675, to: 735, public: true },
    ] }
    const means = Object.fromEntries(Object.keys(typical).map(time =>
      [time, { days: 3, people: time < '11:00' ? 61 : 60 }]))
    expect(quietHours(rink, now, sessions, means).map(w => [w.start, w.pct]))
      .toEqual([[675, 20], [600, 20]])
  })

  it('never recommends a visit based on invalid counts, missing samples or a wrong date', () => {
    for (const sample of [{ days: 3 }, { days: 3, people: -1 }, { days: 1, people: 5 }]) {
      const bad = Object.fromEntries(Object.keys(typical).map(time => [time, sample]))
      expect(quietHours(pool, now, day, bad)).toEqual([])
    }
    expect(quietHours(pool, now, { ...day, day: '2026-12-20' }, typical)).toEqual([])
    expect(quietHours(pool, now, { ...day, tracks: 0 }, typical)).toEqual([])
  })

  it('does not advertise a skating session overridden by a closure', () => {
    const rink = { day: now.day, tracks: 1, events: [
      { from: 615, to: 705, public: true },
      { from: 600, to: 705, closed: true },
      { from: 750, to: 840, public: true },
    ] }
    expect(availability('ice', now, rink).label).toBe('Ślizgawka od 12:30')
    expect(availability('ice', { ...now, minutes: 780 }, rink)).toMatchObject({ open: true, end: 840 })
  })

  it('uses only explicit public hours on a holiday', () => {
    const holiday = { ...day, holiday: true, events: [{ from: 600, to: 660, public: true }] }
    expect(quietHours(pool, now, holiday, typical, 90)).toEqual([])
    expect(quietHours(pool, now, holiday, typical, 60)).toEqual([
      { start: 600, end: 660, days: 4, free: 4, pct: 20 },
    ])
  })
})
