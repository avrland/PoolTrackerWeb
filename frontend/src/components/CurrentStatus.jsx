import useCurrentData from '../hooks/useCurrentData.js'
import { isCount, people } from '../planning.js'
import Icon from './Icon.jsx'

function statusText({ data, status, freshness }, showTotal) {
  if (status === 'loading') return 'Ładowanie danych'
  if (status === 'unavailable') return 'Dane niedostępne'
  if (!showTotal) return freshness

  const values = [data.lastsport, data.lastfamily, data.lastsmall, data.lastice]
  if (!values.every(isCount)) return `Niepełne pomiary · ${freshness}`
  const total = people(values.reduce((sum, value) => sum + value, 0))
  return status === 'stale' ? `Ostatnio: ${total} · Dane nieaktualne` : `Łącznie w obiektach ${total}`
}

export default function CurrentStatus({ showTotal = false, className = '' }) {
  const current = useCurrentData()
  const { status, refetch, isFetching, hasCurrentData, data } = current
  const live = status === 'live'
  return (
    <div className={`items-center gap-2 ${className}`}>
      <span
        role="status"
        title={hasCurrentData ? `Ostatni pomiar · ${data.lastdate}` : undefined}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${live
          ? 'bg-primary/10 border-primary/10 text-primary'
          : 'bg-surface-container border-outline-variant/30 text-on-surface-variant'}`}
      >
        {status === 'loading' ? (
          <span aria-hidden="true" className="loading-wave inline-flex items-center gap-1 h-4 text-primary">
            <span />
            <span />
            <span />
          </span>
        ) : (
          <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${live ? 'bg-primary' : 'bg-outline'}`} />
        )}
        {statusText(current, showTotal)}
      </span>
      {!showTotal && status !== 'loading' && (
        <button type="button" onClick={() => refetch()} disabled={isFetching}
          aria-label="Odśwież pomiary" title="Odśwież pomiary"
          className="inline-flex items-center justify-center size-10 shrink-0 rounded-full bg-surface-glass/80 text-primary hover:bg-primary/10 disabled:opacity-60">
          <Icon name="sync" size={20} className={isFetching ? 'motion-safe:animate-spin' : ''} />
        </button>
      )}
    </div>
  )
}
