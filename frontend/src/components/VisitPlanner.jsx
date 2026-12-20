import { usePlanning } from '../contexts/Planning.jsx'
import { useVisitData } from '../hooks/useVisitData.js'
import useVisitSelection from '../hooks/useVisitSelection.js'
import { firstVisitStart, hasCalendar, publicWindows, quietHours, visitAt } from '../planning.js'
import VisitControls, { ExpiredVisit } from './VisitControls.jsx'
import VisitActions from './VisitActions.jsx'
import VisitResult, {
  NoSchedule, period, RetrySchedule, TypicalError, VisitEstimate, VisitNote,
} from './VisitResult.jsx'

function Suggestions({ pool, selection, calendar, usual, intervals }) {
  const { when, duration } = selection
  if (!intervals.some(w => w.end - Math.max(when.minutes, w.start) >= duration)) {
    return <p>Brak ciągłego przedziału na {duration} min. Wybierz inny dzień lub krótszą wizytę.</p>
  }
  if (!intervals.some(w => firstVisitStart(w, when) + duration <= w.end)) {
    return <p>Wizyta na {duration} min jest możliwa, ale nie zaczyna się o pełnym kwadransie. Sprawdź dokładne godziny poniżej.</p>
  }
  if (usual.isLoading) return <p>Sprawdzam typowe obłożenie…</p>
  if (usual.isError) return <TypicalError retry={usual.refetch} />
  const choices = quietHours(pool, when, calendar, usual.data?.[pool.id], duration)
  if (!choices.length) {
    return <p>Za mało pomiarów do porównania. Poniżej znajdziesz godziny z grafiku.</p>
  }
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {choices.map(visit => (
        <div key={visit.start} className="bg-primary/10 p-4 rounded-xl">
          <VisitEstimate pool={pool} calendar={calendar} visit={visit} />
          <button type="button" className="text-sm font-semibold text-primary underline mt-1 min-h-9"
            aria-label={`Wybierz godzinę ${period(visit.start, visit.end)}`}
            onClick={() => selection.chooseStart(visit.start)}>
            Wybierz godzinę
          </button>
        </div>
      ))}
    </div>
    <VisitNote ice={pool.id === 'ice'} />
  </>
}

function DayPlan({ pool, selection }) {
  const planning = usePlanning()
  const { when, start, duration } = selection
  const { usual, calendars, loading, retry } = useVisitData(when.day, planning)
  if (loading) return <p>Sprawdzam grafik…</p>
  const calendar = calendars[pool.id]
  if (!hasCalendar(calendar, when.day)) return <>
    <NoSchedule pool={pool} />
    <RetrySchedule retry={retry} />
  </>
  const intervals = publicWindows(pool.id, when, calendar).filter(w => w.end > when.minutes)
  const visit = start === null ? null : visitAt(pool, when, calendar, usual.data?.[pool.id], start, duration)
  return <>
    {visit ? <>
      <div className="bg-primary/10 p-4 rounded-xl">
        <VisitResult pool={pool} calendar={calendar} visit={visit} usual={usual} selection={selection} />
      </div>
      {visit.status === 'available' && <>
        {usual.isError ? <TypicalError retry={usual.refetch} /> : <VisitNote ice={pool.id === 'ice'} />}
        <VisitActions key={`${pool.id}-${when.day}-${start}-${duration}`} pool={pool}
          day={when.day} start={start} end={visit.end} />
      </>}
    </> : <Suggestions pool={pool} calendar={calendar} usual={usual} selection={selection} intervals={intervals} />}
    {intervals.length > 0 && (
      <div className="mt-3 border-t border-outline-variant/60 pt-3">
        <p className="font-semibold">{pool.id === 'ice' ? 'Godziny ślizgawek' : 'Godziny z dostępnymi torami'}</p>
        <p className="mt-1 text-on-surface-variant tabular-nums">
          {intervals.map(({ start, end }) => period(start, end)).join(' · ')}
        </p>
      </div>
    )}
  </>
}

export default function VisitPlanner({ pool }) {
  const selection = useVisitSelection({ ice: pool.id === 'ice' })
  return (
    <section className="glass-panel p-stack-md lg:col-span-2 min-w-0" aria-labelledby="visit-heading">
      <h2 id="visit-heading" className="text-lg font-semibold">Zaplanuj wizytę</h2>
      <VisitControls selection={selection} />
      <div className="mt-4 text-sm" aria-live="polite">
        {selection.invalid ? <ExpiredVisit selection={selection} /> : <DayPlan pool={pool} selection={selection} />}
      </div>
    </section>
  )
}
