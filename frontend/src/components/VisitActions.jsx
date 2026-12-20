import { useMemo, useState } from 'react'
import { timeLabel } from '../planning.js'
import { calendarFile } from '../visitCalendar.js'
import Icon from './Icon.jsx'

export default function VisitActions({ pool, day, start, end }) {
  const [copy, setCopy] = useState(null)
  const file = useMemo(() => calendarFile(pool, day, { start, end }), [pool, day, start, end])
  const link = new URL('/pool/' + pool.id, window.location.origin)
  link.search = new URLSearchParams({ visit: day, at: timeLabel(start), duration: end - start })

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link.href)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <a className="inline-flex items-center justify-center gap-2 bg-primary text-on-primary px-4 min-h-11 rounded-xl font-semibold"
          href={file.href} download={file.filename}>
          <Icon name="calendar_month" size={18} /> Pobierz wpis do kalendarza
        </a>
        <button type="button" onClick={copyLink} className="min-h-11 font-semibold text-primary underline">
          Kopiuj link do wizyty
        </button>
      </div>
      {copy === 'copied' && <p role="status" className="text-sm mt-1">Skopiowano link.</p>}
      {copy === 'manual' && (
        <div className="mt-2">
          <label className="flex flex-col gap-1.5 font-medium">
            Link do wizyty
            <input autoFocus onFocus={event => event.target.select()} readOnly value={link.href} aria-describedby="copy-help"
              className="rounded-lg bg-surface-control h-11 border border-outline-variant px-3" />
          </label>
          <p id="copy-help" className="text-xs text-on-surface-variant mt-1">Zaznacz i skopiuj adres ręcznie.</p>
        </div>
      )}
      <p className="text-xs mt-1 text-on-surface-variant">Otwórz plik .ics, żeby dodać wizytę do kalendarza. To nie jest rezerwacja.</p>
    </div>
  )
}
