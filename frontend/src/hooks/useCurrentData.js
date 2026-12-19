import { usePlanning } from '../contexts/Planning.jsx'
import { ageOf } from '../planning.js'
import { useQuery } from '@tanstack/react-query'
import { fetchCurrentData } from '../services/api.js'

export default function useCurrentData({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: ['current'],
    queryFn: fetchCurrentData,
    refetchInterval: 5 * 60 * 1000,
    enabled,
  })
  // The API also fills lastdate with a message when there are no measurements.
  const hasCurrentData = Boolean(query.data?.lastdate) && query.data.date?.length !== 0
  const { now } = usePlanning()
  const age = ageOf(query.data?.lastdate, now)
  const status = hasCurrentData
    ? (query.isError || age > 20 ? 'stale' : 'live')
    : (query.isPending || query.isLoading ? 'loading' : 'unavailable')

  const freshness = status === 'live' ? (age ? `Pomiar ${age} min temu` : 'Pomiar przed chwilą')
    : status === 'stale' ? `Dane nieaktualne · ${query.data.lastdate}` : 'Dane niedostępne'
  return { ...query, hasCurrentData, status, freshness }
}
