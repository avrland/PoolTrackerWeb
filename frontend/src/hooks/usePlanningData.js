import { useQuery } from '@tanstack/react-query'
import { fetchTimetable, fetchTypical } from '../services/api.js'

// Hide paused results until TanStack Query resumes the request on reconnection.
function usePlanningQuery(options) {
  const { data, isError, isLoading, isPaused } = useQuery(options)
  const unavailable = isError || isPaused
  return { data: unavailable ? undefined : data, isLoading }
}

export function useTimetable(day) {
  return usePlanningQuery({
    queryKey: ['calendar', day],
    queryFn: () => fetchTimetable(day),
    staleTime: 10 * 60 * 1000,
    refetchInterval: query => query.state.error || Object.values(query.state.data ?? {}).includes(null)
      ? 60_000 : 600_000,
    retry: 1,
  })
}

export function useTypical(day, enabled = true) {
  return usePlanningQuery({
    queryKey: ['typical', day],
    queryFn: () => fetchTypical(day),
    staleTime: 60 * 60 * 1000,
    enabled,
  })
}
