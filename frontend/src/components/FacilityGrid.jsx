import { usePlanning } from '../contexts/Planning.jsx'
import { availability, bestPool, isCount, trend } from '../planning.js'
import Icon from './Icon.jsx'
import { Link, useLocation } from 'react-router-dom'
import useCurrentData from '../hooks/useCurrentData.js'
import Skeleton from './Skeleton.jsx'
import { POOLS, occupancyColor } from '../facilities.js'

export default function FacilityGrid() {
  const { now, calendars, loadingCalendar } = usePlanning()
  const location = useLocation()
  const { data, status, hasCurrentData, isError, refetch, paused } = useCurrentData()

  const loading = status === 'loading'
  const states = Object.fromEntries(POOLS.map(p => [p.id, availability(p.id, now, calendars[p.id])]))
  const pick = status === 'live' && bestPool(POOLS, data, states)
  return <>
    {pick && <Link to={`/pool/${pick.id}`} state={{ dashboardKey: location.key, origin: pick.id }}
      className="glass-panel flex items-center justify-between gap-3 p-4 md:px-6 border border-primary/30 hover:border-primary">
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-wider">Gdzie teraz popływać?</p>
        <p className="font-bold text-lg mt-1">{pick.label} · {data[pick.pctKey]}%</p>
        <p className="text-sm text-on-surface-variant">{data[pick.lastKey]} z {pick.capacity} osób · {states[pick.id].label}</p>
      </div>
      <Icon name="arrow_forward" variant="rounded" size={24} />
    </Link>}
    {!loading && !hasCurrentData && (isError || paused ?
      <div role="alert" className="text-error text-center">
        {paused ? 'Brak połączenia. Wznowimy pobieranie po powrocie do sieci.' : 'Nie udało się pobrać pomiarów.'}{' '}
        <button className="font-bold underline" onClick={() => refetch()}>Spróbuj ponownie</button>
      </div> : <p>Brak danych z bieżącego dnia.</p>)}
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6" aria-label="Kafelki obiektów" aria-busy={loading}>
      {loading && <span className="sr-only" role="status">Ładowanie zajętości obiektów</span>}
      {POOLS.map((pool) => {
        const { id, label, address, lastKey, pctKey } = pool
        const value = hasCurrentData ? data[lastKey] : null
        const measured = isCount(value) && isCount(data?.[pctKey])
        const state = states[id]
        const percent = measured ? data[pctKey] : null
        const colorClass = occupancyColor(percent)

        return (
          <article
            key={id}
            className="facility-card relative glass-card group px-2 py-4 sm:px-4 flex flex-col items-center text-center gap-3 bg-gradient-to-b from-surface-gradient/80 to-surface-glass/40 motion-safe:hover:-translate-y-1 hover:shadow-[0_12px_40px_rgba(0,0,0,0.08)] transition-all duration-300 border-t-white/80 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-primary"
          >
            <div className="w-full flex flex-col items-center">
              <h3 className="text-sm font-semibold text-on-surface w-full text-balance">
                <Link
                  to={`/pool/${id}`}
                  id={`facility-${id}`}
                  state={{ dashboardKey: location.key, origin: id }}
                  aria-describedby={`address-${id} hours-${id} occupancy-${id} trend-${id}`}
                  className="scroll-mt-24 after:absolute after:inset-0 after:z-20 after:rounded-2xl focus-visible:outline-none"
                >
                  {label}
                </Link>
              </h3>
              <p id={`address-${id}`} className="text-[11px] text-outline uppercase font-medium tracking-wide mt-0.5">{address}</p>
            </div>
            <span id={`hours-${id}`} className={`text-xs font-semibold ${state.open && !state.soon ? 'text-occupancy-low' : 'text-on-surface-variant'}`}>{loadingCalendar ? 'Sprawdzam grafik…' : state.label}</span>
            {loading ? <div id={`occupancy-${id}`}>
              <span className="sr-only">Ładowanie pomiaru</span>
              <Skeleton className="w-16 h-16 !rounded-full my-1" />
            </div> : measured ? <div className="relative w-16 h-16 flex items-center justify-center mt-auto mb-1">
              <svg aria-hidden="true" className="w-full h-full transform -rotate-90 absolute" viewBox="0 0 36 36">
                <path className="text-surface-variant/40" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="2"></path>
                <path
                  className={`${colorClass} motion-safe:transition-all duration-500 ease-out`}
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray={`${Math.min(percent, 100)}, 100`}
                  strokeLinecap="round"
                  strokeWidth="2"
                ></path>
              </svg>
              <div id={`occupancy-${id}`} className="flex flex-col items-center z-10">
                <span className="sr-only">Liczba osób</span>
                <span className="text-lg font-bold text-on-surface leading-none tracking-tight">{value}</span>
                <span className={`text-[11px] font-semibold ${colorClass} leading-tight mt-0.5`}>{percent}%</span>
              </div>
            </div> : <p id={`occupancy-${id}`} className="my-auto py-4 text-sm">Brak pomiaru</p>}
            <p id={`trend-${id}`} className="text-xs text-on-surface-variant mt-auto">
              {measured && (status === 'live' ? trend(pool, data) : 'Dane nieaktualne')}
            </p>
            <span aria-hidden="true"
              className="w-full py-2 bg-primary/5 text-primary rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 group-hover:bg-primary group-hover:text-on-primary group-focus-within:bg-primary group-focus-within:text-on-primary transition-colors duration-200"
            >
              Szczegóły <Icon name="arrow_forward" variant="rounded" size={14} />
            </span>
          </article>
        )
      })}
    </section>
  </>
}
