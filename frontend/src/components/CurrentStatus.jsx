import useCurrentData from '../hooks/useCurrentData.js'

export default function CurrentStatus({ showTotal = false, className = '' }) {
  const { data, status, freshness, hasCurrentData } = useCurrentData()
  const total = hasCurrentData
    ? ['lastsport', 'lastfamily', 'lastsmall', 'lastice'].reduce((sum, key) => sum + (data[key] ?? 0), 0)
    : null
  const label = status === 'loading' ? 'Ładowanie danych'
    : status === 'unavailable' ? 'Dane niedostępne'
    : status === 'stale' ? (showTotal ? `Ostatnio: ${total} osób · Dane nieaktualne` : freshness)
    : showTotal ? `Łącznie w obiektach ${total} osób` : freshness

  return (
    <div
      role="status"
      className={`items-center gap-2 px-3 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${status === 'live' ? 'bg-primary/10 border-primary/10 text-primary' : 'bg-surface-container border-outline-variant/30 text-on-surface-variant'} ${className}`}
    >
      <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${status === 'live' ? 'bg-primary' : 'bg-outline'}`} />
      <span>{label}</span>
    </div>
  )
}
