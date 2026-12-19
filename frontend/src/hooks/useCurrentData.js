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
  const status = hasCurrentData
    ? (query.isError ? 'stale' : 'live')
    : (query.isPending || query.isLoading ? 'loading' : 'unavailable')

  return { ...query, hasCurrentData, status }
}
