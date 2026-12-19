import { expect, it } from 'vitest'
import { ageOf, availability, bestPool, hours, quietHours, timeLabel, trend, warsawNow } from '../planning.js'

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
