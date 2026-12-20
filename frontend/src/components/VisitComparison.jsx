import { Link, useLocation } from 'react-router-dom'
import { usePlanning } from '../contexts/Planning.jsx'
import { POOLS } from '../facilities.js'
import { useVisitData } from '../hooks/useVisitData.js'
import useVisitSelection from '../hooks/useVisitSelection.js'
import { visitAt } from '../planning.js'
import Icon from './Icon.jsx'
import VisitControls, { ExpiredVisit } from './VisitControls.jsx'
import VisitResult, { period, RetrySchedule, TypicalError, VisitNote } from './VisitResult.jsx'

const pools = POOLS.filter(pool => pool.id !== 'ice')

function Results({ selection }) {
  const { when, start, duration, search } = selection
  const { key } = useLocation()
  const planning = usePlanning()
  const { calendars, usual, loading, retry } = useVisitData(when.day, planning)
  if (loading) return <p>Sprawdzam grafik…</p>

  const comparisons = pools.map(pool => ({
    pool, visit: visitAt(pool, when, calendars[pool.id], usual.data?.[pool.id], start, duration),
  }))
  return <>
    <p className="font-semibold mb-3 tabular-nums">
      {when.day.split('-').reverse().join('.')} · {period(start, start + duration)}
    </p>
    <div className="grid gap-3 md:grid-cols-3">
      {comparisons.map(({ pool, visit }) => (
        <article key={pool.id} aria-label={pool.label}
          className={`rounded-xl p-4 ${visit.status === 'available' ? 'bg-primary/10' : 'bg-surface-container'}`}>
          <h3 className="text-base font-semibold mb-2">
            <Link id={`compare-${pool.id}`} to={`/pool/${pool.id}${search}`}
              state={{ dashboardKey: key, origin: pool.id, comparison: true }}
              className="text-primary flex items-center justify-between gap-1 hover:underline scroll-mt-24">
              {pool.label} <Icon name="arrow_forward" size={18} />
            </Link>
          </h3>
          <VisitResult selection={selection} pool={pool} calendar={calendars[pool.id]} visit={visit} usual={usual} />
        </article>
      ))}
    </div>
    {comparisons.some(({ visit }) => visit.status === 'unknown') && <RetrySchedule retry={retry} />}
    {usual.isError && <TypicalError retry={usual.refetch} />}
    <VisitNote />
  </>
}

export default function VisitComparison() {
  const selection = useVisitSelection({ compare: true })
  return (
    <section aria-label="Porównanie pływalni" className="glass-panel p-4 md:px-6">
      <h2>
        <button type="button" className="w-full flex gap-3 min-h-11 text-left items-center text-primary"
          aria-controls="compare-options" aria-expanded={selection.open} id="compare-toggle"
          onClick={() => selection.open ? selection.update(null) : selection.nearest()}>
          <Icon name="calendar_month" size={24} />
          <span className="flex-1">
            <span className="block font-bold">Porównaj pływalnie</span>
            <span className="block text-sm text-on-surface-variant">Sprawdź tory i typowe obłożenie o wybranej godzinie</span>
          </span>
          <svg width="20" height="20" aria-hidden="true" viewBox="0 0 20 20" fill="none"
            className={selection.open ? 'rotate-180' : ''}>
            <path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h2>
      <div id="compare-options" hidden={!selection.open}>
        {selection.open && <>
          <VisitControls selection={selection} />
          <div aria-live="polite" className="mt-4 text-sm">
            {selection.invalid ? <ExpiredVisit selection={selection} /> : <Results selection={selection} />}
          </div>
        </>}
      </div>
    </section>
  )
}
