import { timeLabel, VISIT_LENGTHS } from '../planning.js'

const selectStyle = 'rounded-xl min-w-0 w-full bg-surface-control border border-outline-variant px-3 h-11'
const labelStyle = 'flex flex-col gap-1.5 text-sm font-medium min-w-0'

export default function VisitControls({ selection }) {
  const { dates, when, duration, start, update, options, compare } = selection
  return (
    <div className="grid sm:grid-cols-2 md:grid-cols-[1fr_1fr_1.25fr] gap-3 mt-4">
      <label className={labelStyle}>
        Dzień wizyty
        <select className={selectStyle} value={when.day}
          onChange={event => update({ day: event.target.value })}>
          {dates.map(({ day, label }) => <option key={day} value={day}>{label}</option>)}
        </select>
      </label>
      <label className={labelStyle}>
        Godzina wejścia
        <select className={selectStyle} ref={selection.timeInput} value={start === null ? '' : timeLabel(start)}
          onChange={event => update({ start: options.find(t => timeLabel(t) === event.target.value) ?? null })}>
          {!compare && <option value="">Najlepsze pory</option>}
          {options.map(minute => (
            <option key={minute} value={timeLabel(minute)} disabled={minute < when.minutes || minute + duration > 1440}>
              {timeLabel(minute)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="min-w-0 sm:col-span-2 md:col-span-1">
        <legend className="text-sm font-medium mb-1.5">Długość wizyty</legend>
        <div className="grid grid-cols-3 gap-1 border border-outline-variant bg-surface-control rounded-xl p-1">
          {VISIT_LENGTHS.map(length => (
            <button key={length} type="button" aria-pressed={duration === length}
              onClick={() => update({ duration: length })}
              className={`h-[34px] text-sm font-semibold rounded-lg ${duration === length
                ? 'bg-primary text-on-primary' : 'hover:bg-primary/10 text-on-surface-variant'}`}>
              {length} min
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  )
}

export function ExpiredVisit({ selection }) {
  return (
    <div role="status" className="text-sm mt-4">
      Wybierz nowy termin. Poprzedni minął lub jest poza zakresem grafiku.{' '}
      <button type="button" className="text-primary underline font-semibold" onClick={selection.nearest}>
        {selection.compare ? 'Sprawdź najbliższy termin' : 'Pokaż dzisiejsze propozycje'}
      </button>
    </div>
  )
}
