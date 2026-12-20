import { timeLabel, warsawNow } from './planning.js'

const utc = date => date.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'

function escapeText(text) {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
}

// iCalendar limits physical lines to 75 octets. Keep each UTF-8 character intact.
function foldLine(line) {
  const encoder = new TextEncoder()
  let bytes = 0
  let output = ''
  for (const character of line) {
    const size = encoder.encode(character).length
    if (bytes + size > 75) {
      output += '\r\n '
      bytes = 1
    }
    output += character
    bytes += size
  }
  return output
}

/** One confirmed visit between 06:00 and midnight in Warsaw, downloadable without a server. */
export function calendarFile(pool, day, visit, created = new Date()) {
  // The whole allowed interval is after the early morning DST change.
  const noonUTC = new Date(day + 'T12:00:00Z')
  const localMinutes = warsawNow(noonUTC).minutes
  const instant = minutes => utc(new Date(+noonUTC + (minutes - localMinutes) * 60_000))
  const begin = instant(visit.start)
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PoolTrackerWeb//Wizyta//PL',
    'BEGIN:VEVENT',
    'UID:' + pool.id + '-' + begin + '@basen.bialystok.pl',
    'DTSTAMP:' + utc(created),
    'DTSTART:' + begin,
    'DTEND:' + instant(visit.end),
    'SUMMARY:' + escapeText(pool.label),
    'LOCATION:' + escapeText(pool.address + ', Białystok'),
    'DESCRIPTION:Sprawdź grafik BOSiR przed wyjściem. Ten wpis nie jest rezerwacją.',
    'URL:' + pool.schedule,
    'END:VEVENT', 'END:VCALENDAR', '',
  ]
  return {
    filename: [pool.id, day, timeLabel(visit.start).replace(':', '')].join('-') + '.ics',
    href: 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.map(foldLine).join('\r\n')),
  }
}
