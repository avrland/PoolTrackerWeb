import { useLayoutEffect, useRef } from 'react'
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

function Occupancy({ pool, data, isError }) {
  const percent = data[pool.pctKey]
  return (
    <section className="bg-surface-container-lowest rounded-xl border border-outline-variant p-stack-md shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Aktualne obłożenie</h2>
        <span className="text-xs text-on-surface-variant">{isError ? 'Dane nieaktualne' : 'Dane na żywo'}</span>
      </div>
      <div className="flex items-center justify-between mt-2">
        <p className="text-on-surface-variant">
          <strong className="text-4xl tracking-tight text-on-surface">{data[pool.lastKey]}</strong> / {pool.capacity} osób
        </p>
        <strong className={`text-xl ${occupancyColor(percent)}`}>{percent}%</strong>
      </div>
      <div className="mt-4 h-2 rounded-full bg-surface-container-highest overflow-hidden">
        <div className={`h-full rounded-full bg-current ${occupancyColor(percent)}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
    </section>
  )
}

export default function PoolDetails() {
  const { id } = useParams()
  const pool = POOLS.find(p => p.id === id)
  const { data, isLoading, isError, hasCurrentData, refetch } = useCurrentData()
  const title = useRef(null)
  useLayoutEffect(() => {
    title.current.focus({ preventScroll: true })
  }, [])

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
              <Occupancy pool={pool} data={data} isError={isError} />
            ) : isError ? (
              <div role="alert" className="text-error">
                Błąd ładowania danych. <button className="font-bold underline" onClick={() => refetch()}>Spróbuj ponownie</button>
              </div>
            ) : null}
            <section className="rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm overflow-hidden lg:col-start-1 lg:row-start-1 lg:row-span-2">
              <img src={pool.image} alt={pool.label} className="w-full h-44 md:h-64 object-cover" />
              <div className="p-stack-md">
                <div className="flex items-center justify-between gap-2 flex-wrap font-semibold">
                  <h2>Godziny otwarcia</h2>
                  <span>{pool.hours}</span>
                </div>
                <p className="border-t border-outline-variant/60 mt-4 pt-4 text-on-surface-variant leading-relaxed">{pool.description}</p>
                <a href={pool.mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-5 flex items-center justify-center gap-2 py-3 px-2 bg-primary text-on-primary font-bold rounded-xl hover:brightness-110">
                  Otwórz w Google Maps <Icon name="navigation" variant="outlined" size={20} />
                </a>
              </div>
            </section>
            {!isLoading && (!isError || hasCurrentData) && (
              <PoolOccupancyChart key={id} pool={pool} data={data} isError={isError} />
            )}
          </div>
        </>}
      </div>
    </div>
  )
}
