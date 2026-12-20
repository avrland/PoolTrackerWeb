import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchDateData } from '../services/api.js'

/** Both charts follow Warsaw midnight until the user picks a specific date. */
export default function useDailySeries(today, current) {
  const [selected, setSelected] = useState(null)
  const date = selected ?? today
  const past = date !== today
  const token = current.data?.session_id
  const archive = useQuery({
    queryKey: ['date', date],
    enabled: past && !!token,
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        return await fetchDateData(date, token, signal)
      } catch (error) {
        if (signal.aborted || ![401, 403].includes(error.status)) throw error
        // A tab can outlive its Django session. Renew once, sharing any in-flight refresh.
        const renewed = await current.refetch({ cancelRefetch: false })
        if (signal.aborted || renewed.isError || !renewed.data?.session_id) throw error
        return fetchDateData(date, renewed.data.session_id, signal)
      }
    },
  })

  const query = past ? archive : current
  const missingSession = past && !token
  const loading = query.isLoading || (missingSession && current.isLoading)
  const data = !past && !current.hasCurrentData ? undefined : query.data
  const unavailable = query.isError || query.fetchStatus === 'paused' || missingSession
  return {
    date, past, data, loading,
    failed: !loading && unavailable && !data?.date?.length,
    stale: unavailable || (!past && current.status === 'stale'),
    selectDate: day => setSelected(day === today ? null : day),
    retry: () => (missingSession ? current : query).refetch(),
  }
}
