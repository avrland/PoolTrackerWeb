import { timeLabel } from '../planning.js'

export function period(start, end) {
  return `${timeLabel(start)}–${timeLabel(end)}`
}

export function TypicalError({ retry }) {
  return (
    <p className="mt-3">Nie udało się pobrać średnich.{' '}
      <button type="button" className="text-primary font-semibold underline"
        onClick={() => retry()}>Ponów pobieranie średnich</button>
    </p>
  )
}

export function NoSchedule({ pool }) {
  return (
    <p>Brak potwierdzonego grafiku.{' '}
      <a href={pool.schedule} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold underline">
        Sprawdź w BOSiR
      </a>
    </p>
  )
}

export function RetrySchedule({ retry }) {
  return retry && (
    <button type="button" className="mt-2 text-primary font-semibold underline"
      onClick={() => retry()}>Ponów pobieranie grafiku</button>
  )
}

export function VisitNote({ ice = false }) {
  return (
    <p className="mt-3 text-xs text-on-surface-variant">
      Godziny podajemy według czasu w Polsce. Porównujemy obłożenie o tej samej porze w ten sam dzień tygodnia z ostatnich 8 tygodni.
      {ice ? ' Sprawdź grafik ślizgawek przed wyjściem.' : ' Tor bez rezerwacji może być zajęty przez innych pływaków.'}
    </p>
  )
}

export function VisitEstimate({ pool, calendar, visit, loading = false, failed = false, showTime = true }) {
  const { start, end, pct, days, free } = visit
  return <>
    <div className="flex flex-wrap justify-between items-baseline gap-x-3">
      {showTime && <strong className="text-lg text-primary tabular-nums">{period(start, end)}</strong>}
      {loading ? <span>Sprawdzam typowe obłożenie…</span>
        : failed ? null : pct === null ? <span>Za mało pomiarów do porównania.</span>
          : <span className="font-semibold tabular-nums">Zwykle {pct}%</span>}
    </div>
    {pool.id !== 'ice' && <p className="mt-1">Tory bez rezerwacji · min. {free} z {calendar.tracks}</p>}
    {days !== null && !failed && <p className="text-xs mt-1 text-on-surface-variant">Co najmniej {days} dni pomiarów</p>}
  </>
}

function LanePlan({ lanes }) {
  const { continuous, periods } = lanes
  return (
    <div className="mt-2 border-t border-outline-variant/60 pt-2">
      <p>{continuous.length
        ? `Bez rezerwacji przez całą wizytę · ${continuous.length === 1 ? 'tor' : 'tory'} ${continuous.join(', ')}`
        : 'W trakcie wizyty trzeba zmienić tor.'}</p>
      {periods.length > 1 && (
        <details>
          <summary className="py-2 cursor-pointer text-primary font-semibold">Numery torów w trakcie wizyty</summary>
          <ul className="space-y-1 tabular-nums">
            {periods.map(({ from, to, tracks }) => (
              <li key={from} className="flex flex-wrap gap-x-3">
                <span>{period(from, to)}</span>
                <span>{tracks.length === 1 ? 'Tor' : 'Tory'} {tracks.join(', ')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export default function VisitResult({ selection, calendar, pool, visit, usual }) {
  if (visit.status === 'unknown') return <NoSchedule pool={pool} />
  if (visit.status === 'blocked') return (
    <div>
      <p>Brak ciągłego przedziału na {selection.duration} min.</p>
      {visit.next === null ? <p className="mt-1">Wybierz inny dzień lub godzinę.</p> : (
        <button type="button" className="mt-1 min-h-10 text-primary font-semibold underline"
          onClick={() => selection.chooseStart(visit.next)}>
          Sprawdź od {timeLabel(visit.next)}
        </button>
      )}
    </div>
  )
  return <>
    <VisitEstimate pool={pool} calendar={calendar} visit={visit} loading={usual.isLoading}
      failed={usual.isError} showTime={!selection.compare} />
    {!selection.compare && visit.lanes && <LanePlan lanes={visit.lanes} />}
  </>
}
