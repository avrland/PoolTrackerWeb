import { useQuery } from '@tanstack/react-query'
import { usePlanning } from '../contexts/Planning.jsx'
import { availability, hours, quietHours, timeLabel, trend } from '../planning.js'
import { fetchTypical, fetchDateData } from '../services/api.js'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import useCurrentData from '../hooks/useCurrentData.js'
import LoadingSpinner from '../components/LoadingSpinner.jsx'
import PoolOccupancyChart from '../components/PoolOccupancyChart.jsx'
import { POOLS } from '../components/FacilityGrid.jsx'

function occupancyColor(percent) {
  if (percent >= 80) return 'text-occupancy-high'
  if (percent >= 50) return 'text-amber-800 [[data-theme=dark]_&]:text-occupancy-medium'
  return 'text-occupancy-low'
}

function PoolNavigation({ selected, data }) {
  const { state } = useLocation()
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
              to={`/pool/${pool.id}`}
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
              {percent != null && (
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
      <div className="flex items-center justify-between gap-2">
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
  const { data, isLoading, isError, hasCurrentData, refetch, status, freshness } = useCurrentData()
  const { now, calendars, loadingCalendar } = usePlanning()
  const [selected, setSelected] = useState(null)
  const date = selected || now.day
  const past = date !== now.day
  const typicalQuery = day => ({
    queryKey: ['typical', day], queryFn: () => fetchTypical(day), staleTime: 3600000, enabled: !!pool,
  })
  const usual = useQuery(typicalQuery(now.day))
  const historical = useQuery({ ...typicalQuery(date), enabled: !!pool && past })
  const comparison = past ? historical : usual
  const archive = useQuery({
    queryKey: ['date', date], queryFn: () => fetchDateData(date, data.session_id),
    enabled: past && !!data?.session_id, staleTime: Infinity,
  })
  const windows = pool ? quietHours(pool, now, calendars[id], usual.data?.[id]) : []
  const ranges = hours(id, now.weekday).map(([a,b]) => `${timeLabel(a)}–${timeLabel(b)}`).join(', ')
  const title = useRef(null)
  useLayoutEffect(() => {
    title.current.focus({ preventScroll: true })
  }, [id])

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[286px_minmax(0,1fr)] lg:gap-6">
      <PoolNavigation selected={id} data={hasCurrentData ? data : null} />
      <div className="min-w-0">
        <h1 ref={title} tabIndex={-1} aria-live="polite" className="font-bold text-2xl md:text-3xl tracking-tight outline-none">
          {pool?.label ?? 'Obiekt nie został znaleziony'}
        </h1>
        {pool && <>
          <p className="mt-1 mb-5 text-on-surface-variant">{pool.address}, Białystok</p>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {isLoading ? <LoadingSpinner /> : hasCurrentData && data[pool.lastKey] != null && data[pool.pctKey] != null ? (
              <Occupancy pool={pool} data={data} freshness={freshness} status={status} />
            ) : isError ? (
              <div role="alert" className="text-error">
                Błąd ładowania danych. <button className="font-bold underline" onClick={() => refetch()}>Spróbuj ponownie</button>
              </div>
            ) : <p className="glass-panel p-stack-md">Brak aktualnych pomiarów.</p>}
            <section className="glass-panel p-stack-md">
              <h2 className="text-lg font-semibold">Godziny otwarcia</h2>
              <p className="text-primary font-bold mt-2">{loadingCalendar ? 'Sprawdzam grafik…' : availability(id, now, calendars[id]).label}</p>
              <p className="text-sm mt-1">{ranges ? `Standardowo dziś · ${ranges}` : pool.hours}</p>
              <p className="text-xs mt-2 text-on-surface-variant">Sprawdź grafik przed wyjściem. Godziny mogą się zmienić.</p>
            </section>
            <section className="glass-panel p-stack-md lg:col-span-2">
              <h2 className="text-lg font-semibold">Kiedy przyjść dzisiaj?</h2>
              <div className="mt-3 flex flex-wrap gap-3">
                {windows.map(({ start, pct, days }) => <div key={start} className="bg-primary/10 px-4 py-3 rounded-xl flex-1">
                  <strong className="text-primary whitespace-nowrap">{timeLabel(start)}–{timeLabel(start + 60)}</strong>
                  <p className="text-sm">Zwykle {pct}% · min. {days} dni pomiarów</p>
                </div>)}
                {!windows.length && <p className="text-sm">{loadingCalendar || usual.isLoading ? 'Sprawdzam godziny…'
                  : !calendars[id] ? 'Grafik BOSiR jest niedostępny.'
                  : usual.isError ? 'Nie udało się pobrać danych historycznych.'
                  : 'Na dziś nie znaleźliśmy pełnej godziny z dostępnym grafikiem i pomiarami z co najmniej dwóch dni.'}</p>}
              </div>
              <p className="text-xs mt-3 text-on-surface-variant">Najniższa średnia zajętość w pozostałych godzinach. Porównujemy te same dni tygodnia z poprzednich 8 tygodni.</p>
            </section>
            <div className="min-w-0 lg:col-span-2">
              <PoolOccupancyChart pool={pool} data={past ? archive.data : data}
                isError={!past && status === 'stale'} loading={past ? archive.isLoading || isLoading : isLoading}
                failed={past ? archive.isError || !data?.session_id : isError && !hasCurrentData}
                date={date} today={now.day} selectDate={day => setSelected(day === now.day ? null : day)}
                typical={comparison.data?.[id]} />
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
