import { useMemo, useState } from 'react'
import { usePlanning } from '../contexts/Planning.jsx'
import { useTimetable, useTypical } from '../hooks/useVisitData.js'
import { firstVisitStart, hasCalendar, publicWindows, quietHours, timeLabel, visitDays, VISIT_LENGTHS } from '../planning.js'

function period(start, end) {
  return `${timeLabel(start)}–${timeLabel(end)}`
}

function Suggestions({ pool, when, calendar, duration, usual, intervals }) {
  if (!intervals.some(w => w.end - Math.max(when.minutes, w.start) >= duration)) {
    return <p>Brak ciągłego przedziału na {duration} min. Wybierz inny dzień lub krótszą wizytę.</p>
  }
  if (!intervals.some(w => firstVisitStart(w, when) + duration <= w.end)) {
    return <p>Wizyta na {duration} min jest możliwa, ale nie zaczyna się o pełnym kwadransie. Sprawdź dokładne godziny poniżej.</p>
  }
  if (usual.isLoading) return <p>Sprawdzam typowe obłożenie…</p>
  if (usual.isError) return (
    <p>Nie udało się pobrać średnich.{' '}
      <button type="button" className="text-primary font-semibold underline"
        onClick={() => usual.refetch()}>Ponów pobieranie średnich</button>
    </p>
  )
  const choices = quietHours(pool, when, calendar, usual.data?.[pool.id], duration)
  if (!choices.length) {
    return <p>Za mało pomiarów do porównania. Poniżej znajdziesz godziny z grafiku.</p>
  }
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {choices.map(({ start, end, pct, days, free }) => (
        <div key={start} className="bg-primary/10 p-4 rounded-xl">
          <div className="flex flex-wrap justify-between items-baseline gap-x-3">
            <strong className="text-lg text-primary tabular-nums">{period(start, end)}</strong>
            <span className="font-semibold">Zwykle {pct}%</span>
          </div>
          {pool.id !== 'ice' && <p className="mt-1">Tory bez rezerwacji · min. {free} z {calendar.tracks}</p>}
          <p className="text-xs mt-1 text-on-surface-variant">Co najmniej {days} dni pomiarów</p>
        </div>
      ))}
    </div>
    <p className="mt-3 text-xs text-on-surface-variant">
      Porównujemy obłożenie o tej samej porze w ten sam dzień tygodnia z ostatnich 8 tygodni.
      {pool.id !== 'ice' && ' Tor bez rezerwacji może być zajęty przez innych pływaków.'}
    </p>
  </>
}

export default function VisitPlanner({ pool }) {
  const { now, calendars, loadingCalendar, refetchCalendar } = usePlanning()
  const [selected, setSelected] = useState(null)
  const [duration, setDuration] = useState(60)
  const dates = useMemo(() => visitDays(now.day), [now.day])
  const choice = dates.find(d => d.day === selected) ?? dates[0]
  const today = choice.day === now.day
  const when = today ? now : { ...choice, minutes: 0 }
  const future = useTimetable(choice.day, !today)
  const usual = useTypical(choice.day)
  const calendar = today ? calendars[pool.id] : !future.isError && future.data?.[pool.id]
  const loading = today ? loadingCalendar : future.isLoading
  const retry = today ? refetchCalendar : future.refetch
  const intervals = publicWindows(pool.id, when, calendar).filter(w => w.end > when.minutes)

  return (
    <section className="glass-panel p-stack-md lg:col-span-2 min-w-0" aria-labelledby="visit-heading">
      <h2 id="visit-heading" className="text-lg font-semibold">Zaplanuj wizytę</h2>
      <div className="grid sm:grid-cols-2 gap-3 mt-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Dzień wizyty
          <select className="rounded-xl min-w-0 w-full bg-surface-control border border-outline-variant px-3 h-11"
            value={choice.day} onChange={event => setSelected(event.target.value === now.day ? null : event.target.value)}>
            {dates.map(({ day, label }) => <option key={day} value={day}>{label}</option>)}
          </select>
        </label>
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium mb-1.5">Długość wizyty</legend>
          <div className="grid grid-cols-3 gap-1 border border-outline-variant bg-surface-control rounded-xl p-1">
            {VISIT_LENGTHS.map(length => (
              <button key={length} type="button" aria-pressed={duration === length}
                onClick={() => setDuration(length)}
                className={`h-[34px] text-sm font-semibold rounded-lg ${duration === length
                  ? 'bg-primary text-on-primary' : 'hover:bg-primary/10 text-on-surface-variant'}`}>
                {length} min
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="mt-4 text-sm" aria-live="polite" aria-busy={loading}>
        {loading ? <p>Sprawdzam grafik…</p> : !hasCalendar(calendar, choice.day) ? (
          <p>Brak potwierdzonego grafiku.{' '}
            {retry && <button className="text-primary font-semibold underline" type="button"
              onClick={() => retry()}>Ponów pobieranie grafiku</button>}{' '}
            <a href={pool.schedule} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold underline">
              Sprawdź w BOSiR
            </a>
          </p>
        ) : (
          <Suggestions pool={pool} when={when} calendar={calendar} duration={duration}
            usual={usual} intervals={intervals} />
        )}
      </div>
      {intervals.length > 0 && !loading && (
        <div className="mt-3 border-t border-outline-variant/60 pt-3 text-sm">
          <p className="font-semibold">{pool.id === 'ice' ? 'Godziny ślizgawek' : 'Godziny z dostępnymi torami'}</p>
          <p className="mt-1 text-on-surface-variant tabular-nums">
            {intervals.map(({ start, end }) => period(start, end)).join(' · ')}
          </p>
        </div>
      )}
    </section>
  )
}
