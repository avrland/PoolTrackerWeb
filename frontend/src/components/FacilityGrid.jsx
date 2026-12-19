import { usePlanning } from '../contexts/Planning.jsx'
import { availability, bestPool, trend } from '../planning.js'
import Icon from './Icon.jsx'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import useCurrentData from '../hooks/useCurrentData.js'
import Skeleton from './Skeleton.jsx'

export const POOLS = [
  {
    id: 'small',
    schedule: 'https://miejskoaktywni.pl/kameralna',
    prices: 'https://miejskoaktywni.pl/cennik-plywalni-kameralnej-1039',
    label: 'Pływalnia Kameralna',
    address: 'ul. Mazowiecka 39C',
    city: '15-302 Białystok',
    lastKey: 'lastsmall',
    pctKey: 'small_percent',
    capacity: 30,
    image: '/assets/img/small.jpg',
    mapsUrl: 'https://maps.app.goo.gl/YTTwYV16m3tyxoW76',
    description: 'Pływalnia Kameralna to przytulny obiekt idealny dla osób szukających spokoju i kameralnej atmosfery podczas treningu.',
  },
  {
    id: 'sport',
    schedule: 'https://miejskoaktywni.pl/sportowa',
    prices: 'https://miejskoaktywni.pl/cennik-plywalni-sportowej-1035',
    label: 'Pływalnia Sportowa',
    address: 'ul. Włókiennicza 4',
    city: '15-465 Białystok',
    lastKey: 'lastsport',
    pctKey: 'sport_percent',
    capacity: 120,
    image: '/assets/img/sport.jpg',
    mapsUrl: 'https://maps.app.goo.gl/KXXXf2iYu16VJgCz5',
    description: 'Pływalnia Sportowa BOSiR to nowoczesny kompleks wodny z 25-metrowym basenem sportowym i strefą rekreacyjną.',
  },
  {
    id: 'family',
    schedule: 'https://miejskoaktywni.pl/rodzinna',
    prices: 'https://miejskoaktywni.pl/cennik-plywalni-rodzinnej-1018',
    label: 'Pływalnia Rodzinna',
    address: 'ul. Stroma 1A',
    city: '15-661 Białystok',
    lastKey: 'lastfamily',
    pctKey: 'family_percent',
    capacity: 150,
    image: '/assets/img/family.jpg',
    mapsUrl: 'https://maps.app.goo.gl/gpSoMPBoRtcT9dw89',
    description: 'Pływalnia Rodzinna oferuje szeroki wybór atrakcji dla dzieci i dorosłych, w tym zjeżdżalnie i brodziki.',
  },
  {
    id: 'ice',
    schedule: 'https://miejskoaktywni.pl/lodowisko',
    prices: 'https://miejskoaktywni.pl/cennik-lodowiska-hali-1046',
    label: 'Lodowisko',
    address: 'ul. 11 Listopada 28',
    city: '15-320 Białystok',
    lastKey: 'lastice',
    pctKey: 'ice_percent',
    capacity: 300,
    image: '/assets/img/ice.jpg',
    mapsUrl: 'https://maps.app.goo.gl/WTfr4wwKsGnKtJUQ9',
    hours: 'Według grafiku ślizgawek',
    description: 'Sztuczne lodowisko BOSiR zaprasza na ślizgawki ogólnodostępne w sezonie zimowym.',
  },
]

function getOccupancyColor(percent) {
  if (percent >= 80) return 'text-occupancy-high'
  if (percent >= 50) return 'text-occupancy-medium'
  return 'text-occupancy-low'
}

export default function FacilityGrid({ onSessionId }) {
  const { now, calendars, loadingCalendar } = usePlanning()
  const location = useLocation()
  const { data, status, hasCurrentData, isError, error, refetch } = useCurrentData()

  useEffect(() => {
    if (onSessionId && data?.session_id) onSessionId(data.session_id)
  }, [data, onSessionId])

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
    {!loading && !hasCurrentData && (isError ?
      <div role="alert" className="text-error text-center">Błąd ładowania danych: {error.message}{' '}
        <button className="font-bold underline" onClick={() => refetch()}>Spróbuj ponownie</button>
      </div> : <p>Brak danych z bieżącego dnia.</p>)}
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6" aria-label="Kafelki obiektów" aria-busy={loading}>
      {loading && <span className="sr-only" role="status">Ładowanie zajętości obiektów</span>}
      {POOLS.map((pool) => {
        const { id, label, address, lastKey, pctKey } = pool
        const value = hasCurrentData ? data[lastKey] : null
        const measured = Number.isFinite(value) && Number.isFinite(data?.[pctKey])
        const state = states[id]
        const percent = Math.min(data?.[pctKey] || 0, 100)
        const colorClass = getOccupancyColor(percent)

        return (
          <Link
            key={id}
            to={`/pool/${id}`}
            id={`facility-${id}`}
            state={{ dashboardKey: location.key, origin: id }}
            style={{ scrollMarginTop: '5rem' }}
            aria-label={label}
            aria-describedby={`hours-${id} occupancy-${id} trend-${id}`}
            className="facility-card glass-card group px-2 py-4 sm:px-4 flex flex-col items-center text-center gap-3 bg-gradient-to-b from-surface-gradient/80 to-surface-glass/40 hover:-translate-y-1 hover:shadow-[0_12px_40px_rgba(0,0,0,0.08)] transition-all duration-300 border-t-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <div className="w-full flex flex-col items-center">
              <h3 className="text-sm font-semibold text-on-surface w-full text-balance">{label}</h3>
              <p className="text-[10px] text-outline uppercase font-medium tracking-wider mt-0.5">{address}</p>
            </div>
            <span id={`hours-${id}`} className={`text-xs font-semibold ${state.open && !state.soon ? 'text-occupancy-low' : 'text-on-surface-variant'}`}>{loadingCalendar ? 'Sprawdzam grafik…' : state.label}</span>
            {loading ? <Skeleton className="w-16 h-16 !rounded-full my-1" /> : measured ? <div className="relative w-16 h-16 flex items-center justify-center mt-auto mb-1">
              <svg className="w-full h-full transform -rotate-90 absolute" viewBox="0 0 36 36">
                <path className="text-surface-variant/40" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="2"></path>
                <path 
                  className={`${colorClass} drop-shadow-md transition-all duration-1000 ease-out`} 
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" 
                  fill="none" 
                  stroke="currentColor" 
                  strokeDasharray={`${percent}, 100`} 
                  strokeLinecap="round" 
                  strokeWidth="2"
                ></path>
              </svg>
              <div id={`occupancy-${id}`} className="flex flex-col items-center z-10">
                <span className="sr-only">Liczba osób</span>
                <span className="text-lg font-bold text-on-surface leading-none tracking-tight">{value}</span>
                <span className={`text-[10px] font-semibold ${colorClass} leading-tight mt-0.5`}>{percent}%</span>
              </div>
            </div> : <p id={`occupancy-${id}`} className="my-auto py-4 text-sm">Brak pomiaru</p>}
            <p id={`trend-${id}`} className="text-xs text-on-surface-variant mt-auto">
              {measured && (status === 'live' ? trend(pool, data) : 'Dane nieaktualne')}
            </p>
            <span
              className="w-full py-2 bg-primary/5 text-primary rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 group-hover:bg-primary group-hover:text-on-primary group-focus-visible:bg-primary group-focus-visible:text-on-primary transition-colors duration-200"
            >
              Szczegóły <Icon name="arrow_forward" variant="rounded" size={14} />
            </span>
          </Link>
        )
      })}
    </section>
  </>
}
