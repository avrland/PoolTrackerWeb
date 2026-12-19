import { usePlanning } from '../contexts/Planning.jsx'
import { ageOf } from '../planning.js'
import { useQuery } from '@tanstack/react-query'
import { fetchCurrentData } from '../services/api.js'

const MAX_AGE_MINUTES = 20

/** Share one query per Warsaw day. A failed refresh never advances the measurement time. */
export default function useCurrentData() {
  const { now } = usePlanning()
  const query = useQuery({
    queryKey: ['current', now.day],
    queryFn: fetchCurrentData,
    refetchInterval: 5 * 60 * 1000,
  })
  const age = ageOf(query.data?.lastdate, now)
  const hasCurrentData = Number.isFinite(age) && query.data.date?.length !== 0
  const paused = query.fetchStatus === 'paused'
  const status = hasCurrentData
    ? (paused || query.isError || age > MAX_AGE_MINUTES ? 'stale' : 'live')
    : (query.isLoading ? 'loading' : 'unavailable')

  const freshness = status === 'live' ? (age ? `Pomiar ${age} min temu` : 'Pomiar przed chwilą')
    : status === 'stale' ? `Dane nieaktualne · ${query.data.lastdate}` : 'Dane niedostępne'
  return { ...query, hasCurrentData, status, freshness, paused }
}
