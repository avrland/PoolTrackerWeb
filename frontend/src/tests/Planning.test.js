import { expect, it } from 'vitest'
import { ageOf, availability, hasCalendar, hours, trend, warsawNow } from '../planning.js'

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

it('uses an exact 30-minute measurement and never invents missing readings', () => {
  const data = {date:['2026-12-19 09:30','2026-12-19 10:00'], small:[0,2], lastsmall:2}
  expect(trend(pool, data)).toBe('↗ +2 osoby w 30 min')
  expect(trend(pool, {...data, small:[null,2]})).toBeNull()
})

describe('current public hours', () => {
  const day = { ...calendar, events: [
    { from: 620, to: 650, tracks: ['1', '2'] },
    { from: 630, to: 675, tracks: ['2', '3'] },
    { from: 700, to: 705, closed: true, tracks: [] },
  ] }

  it('counts overlapping reservations only once', () => {
    expect(availability('small', { ...now, minutes: 630 }, day)).toMatchObject({ free: 1, end: 700 })
  })

  it('does not create a list of free lanes from incomplete or inconsistent schedules', () => {
    expect(hasCalendar({ ...day, tracks: 9999999 }, now.day)).toBe(false)
    for (const event of [null, {}, { from: 720, to: 710, tracks: ['1'] }, { from: 600, to: 690, tracks: ['5'] },
      { from: 600, to: 690, tracks: '1,2' }, { from: 515, to: 1520, tracks: ['1'] },
      { from: 610, to: 660 }, { from: 450, to: 540, tracks: ['0'] },
      { from: 615, to: 690, public: 'false', tracks: ['1'] }, { from: 615, to: 690, tracks: [[1]] }]) {
      const broken = { ...day, events: [day.events[0], event] }
      expect(hasCalendar(broken, now.day)).toBe(false)
    }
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
    expect(availability('small', now, holiday)).toMatchObject({ open: true, end: 660, free: 4 })
    expect(availability('small', { ...now, minutes: 660 }, holiday).open).toBeFalsy()
  })
})
