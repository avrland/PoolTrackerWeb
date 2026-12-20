import { describe, expect, it } from 'vitest'
import { calendarFile } from '../visitCalendar.js'
import { POOLS } from '../facilities.js'

const sport = POOLS.find(pool => pool.id === 'sport')
const created = new Date('2026-01-01T00:00:01.222Z')
const visit = { start: 615, end: 705 }

function unpack(pool, day, interval = visit) {
  const file = calendarFile(pool, day, interval, created)
  expect(file.href).toMatch(/^data:text\/calendar;charset=utf-8,/)
  const text = decodeURIComponent(file.href.split(',')[1])
  expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
  expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true)
  expect(text.replaceAll('\r\n', '')).not.toMatch(/[\n\r]/)
  for (const line of text.split('\r\n')) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  }
  return { name: file.filename, text: text.replaceAll('\r\n ', '') }
}

describe('Warsaw calendar export', () => {
  it.each([
    ['2026-03-28', '091500', '104500'],
    ['2026-03-29', '081500', '094500'],
    ['2026-10-24', '081500', '094500'],
    ['2026-10-25', '091500', '104500'],
  ])('encodes the actual UTC interval for %s', (day, start, end) => {
    const { text, name } = unpack(sport, day)
    const date = day.replaceAll('-', '')
    expect(name).toBe(`sport-${day}-1015.ics`)
    expect(text).toContain('DTSTAMP:20260101T000001Z')
    expect(text).toContain(`DTSTART:${date}T${start}Z`)
    expect(text).toContain(`DTEND:${date}T${end}Z`)
    expect(text).toContain('SUMMARY:Pływalnia Sportowa')
    expect(text).toContain('LOCATION:ul. Włókiennicza 4\\, Białystok')
    expect(text).toContain('URL:' + sport.schedule)
    expect(text).not.toMatch(/ORGANIZER|ATTENDEE|METHOD:REQUEST|session_id/)
    expect(text.match(/UID:.+/g)).toHaveLength(1)
    expect(text.match(/UID:.+/g)).toEqual(unpack(sport, day).text.match(/UID:.+/g))
  })

  it('handles a late skating session ending at Warsaw midnight', () => {
    const { text } = unpack(POOLS.find(p => p.id === 'ice'), '2026-12-31', { start: 1395, end: 1440 })
    expect(text).toContain('DTSTART:20261231T221500Z')
    expect(text).toContain('DTEND:20261231T230000Z')
  })

  it('folds long UTF-8 lines and escapes text without creating extra calendar fields', () => {
    const label = 'Pływalnia ' + 'Żółć'.repeat(26)
    const { text } = unpack({ ...sport, label, address: 'A;B,C\\D\r\nATTENDEE:fake' }, '2026-12-21')
    expect(text).toContain('SUMMARY:' + label)
    expect(text).toContain('LOCATION:A\\;B\\,C\\\\D\\nATTENDEE:fake')
    expect(text).not.toContain('\r\nATTENDEE')
  })
})
