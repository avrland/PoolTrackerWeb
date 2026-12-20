import VisitPlanner from '../components/VisitPlanner.jsx'
import { usePlanning } from '../contexts/Planning.jsx'
import { availability, hours, isCount, timeLabel, trend } from '../planning.js'
import { useTypical } from '../hooks/useVisitData.js'
import { visitSearch } from '../hooks/useVisitSelection.js'
import useDailySeries from '../hooks/useDailySeries.js'
import { useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import useCurrentData from '../hooks/useCurrentData.js'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PoolOccupancyChart from '../components/PoolOccupancyChart.jsx'
import { POOLS, occupancyColor } from '../facilities.js'

function PoolNavigation({ selected, data }) {
  const { state, search } = useLocation()
  const visit = visitSearch(search)
  return (
    <nav aria-label="Obiekty BOSiR" className="sticky top-16 z-20 -mx-4 px-3 py-3 bg-background border-b border-outline-variant/50 lg:mx-0 lg:top-24 lg:bg-transparent lg:p-0 lg:border-0">
      <h2 className="hidden lg:block text-lg font-bold mb-4">Obiekty BOSiR</h2>
      <div className="grid grid-cols-4 gap-1 sm:gap-3 lg:grid-cols-1">
        {POOLS.map(pool => {
          const current = pool.id === selected
          const percent = data?.[pool.pctKey]
          return (
            <Link
              key={pool.id}
              to={`/pool/${pool.id}${visit}`}
              replace
              state={state}
              aria-current={current ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-12 gap-0.5 rounded-xl border py-2 font-semibold text-[clamp(10px,2.9vw,14px)] lg:flex-row lg:justify-start lg:gap-2 lg:p-3 lg:text-sm transition-colors hover:border-primary ${
                current ? 'bg-primary text-on-primary border-primary lg:bg-primary/10 lg:text-primary'
                  : 'bg-surface-container-low lg:bg-surface-container-lowest border-outline-variant/50 text-on-surface'
              }`}
            >
              <img src={pool.image} alt="" className="hidden lg:block w-11 h-11 object-cover rounded-lg" />
              <span>
                <span className="lg:hidden">{pool.label.replace('Pływalnia ', '')}</span>
                <span className="hidden lg:block">{pool.label}</span>
                <span className="hidden lg:block text-xs font-normal text-on-surface-variant">{pool.address}</span>
              </span>
              {isCount(percent) && isCount(data?.[pool.lastKey]) && (
                <strong className={`lg:ml-auto ${current ? 'lg:text-primary' : occupancyColor(percent)}`}>{percent}%</strong>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function Occupancy({ pool, data, freshness, status }) {
  const percent = data[pool.pctKey]
  return (
    <section className="bg-surface-container-lowest rounded-xl border border-outline-variant p-stack-md shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 className="text-lg font-semibold">{status === 'stale' ? 'Ostatnie obłożenie' : 'Aktualne obłożenie'}</h2>
        <span className="text-xs text-on-surface-variant">{freshness}</span>
      </div>
      <div className="flex items-center justify-between mt-2">
        <p className="text-on-surface-variant">
          <strong className="text-4xl tracking-tight text-on-surface">{data[pool.lastKey]}</strong> / {pool.capacity} osób
        </p>
        <strong className={`text-xl ${occupancyColor(percent)}`}>{percent}%</strong>
      </div>
      {status === 'live' && <p className="mt-1 text-sm text-on-surface-variant">{trend(pool, data)}</p>}
      <div className="mt-4 h-2 rounded-full bg-surface-container-highest overflow-hidden">
        <div className={`h-full rounded-full bg-current ${occupancyColor(percent)}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
    </section>
  )
}

export default function PoolDetails() {
  const { id } = useParams()
  const pool = POOLS.find(p => p.id === id)
  const current = useCurrentData()
  const { data, isLoading, isError, hasCurrentData, refetch, status, freshness } = current
  const { now, calendars, loadingCalendar } = usePlanning()
  const daily = useDailySeries(now.day, current)
  const { date } = daily
  const comparison = useTypical(date, !!pool)
  const state = availability(id, now, calendars[id])
  const ranges = hours(id, now.weekday).map(([a,b]) => `${timeLabel(a)}–${timeLabel(b)}`).join(', ')
  const title = useRef(null)
  useLayoutEffect(() => {
    title.current.focus({ preventScroll: true })
  }, [id])

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[286px_minmax(0,1fr)] lg:gap-6">
      <PoolNavigation selected={id} data={hasCurrentData && status === 'live' ? data : null} />
      <div className="min-w-0">
        <h1 ref={title} tabIndex={-1} aria-live="polite" className="font-bold text-2xl md:text-3xl tracking-tight outline-none">
          {pool?.label ?? 'Obiekt nie został znaleziony'}
        </h1>
        {pool && <>
          <p className="mt-1 mb-5 text-on-surface-variant">{pool.address}, Białystok</p>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {isLoading ? <LoadingSpinner /> : hasCurrentData && isCount(data[pool.lastKey]) && isCount(data[pool.pctKey]) ? (
              <Occupancy pool={pool} data={data} freshness={freshness} status={status} />
            ) : isError ? (
              <div role="alert" className="text-error">
                Błąd ładowania danych. <button className="font-bold underline" onClick={() => refetch()}>Spróbuj ponownie</button>
              </div>
            ) : <p className="glass-panel p-stack-md">Brak aktualnych pomiarów.</p>}
            <section className="glass-panel p-stack-md">
              <h2 className="text-lg font-semibold">Godziny otwarcia</h2>
              <p className="text-primary font-bold mt-2">{loadingCalendar ? 'Sprawdzam grafik…' : state.label}</p>
              {!loadingCalendar && id !== 'ice' && state.open && (
                <p className="text-sm mt-1">Bez rezerwacji teraz · {state.free} z {calendars[id].tracks} torów</p>
              )}
              <p className="text-sm mt-1">{ranges ? `Standardowo dziś · ${ranges}` : pool.hours}</p>
              <p className="text-xs mt-2 text-on-surface-variant">Sprawdź grafik przed wyjściem. Godziny mogą się zmienić.</p>
            </section>
            <VisitPlanner pool={pool} />
            <div className="min-w-0 lg:col-span-2">
              <PoolOccupancyChart pool={pool} data={daily.data} date={date} today={now.day}
                isError={daily.stale} loading={daily.loading} failed={daily.failed}
                selectDate={daily.selectDate} retry={daily.retry} typical={comparison.data?.[id]} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
              {[[pool.mapsUrl, 'Google Maps'], [pool.prices, 'Cennik'], [pool.schedule, id === 'ice' ? 'Grafik ślizgawek' : 'Rezerwacje torów']].map(([href, label]) =>
                <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="flex justify-center gap-2 items-center text-sm font-bold rounded-xl bg-primary text-on-primary py-3">
                  {label} <Icon name="arrow_forward" variant="rounded" size={18} />
                </a>)}
            </div>
            <section className="glass-panel overflow-hidden lg:col-span-2 sm:flex items-center">
              <img src={pool.image} alt={pool.label} className="w-full sm:w-2/5 h-44 object-cover" />
              <p className="p-stack-md text-on-surface-variant">{pool.description}</p>
            </section>
          </div>
        </>}
      </div>
    </div>
  )
}
