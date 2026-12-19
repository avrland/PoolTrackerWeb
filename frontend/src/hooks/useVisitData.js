import { useQuery } from '@tanstack/react-query'
import { fetchTimetable, fetchTypical } from '../services/api.js'

export function useTimetable(day, enabled = true) {
  return useQuery({
    queryKey: ['calendar', day],
    queryFn: () => fetchTimetable(day),
    enabled,
    staleTime: 10 * 60 * 1000,
    refetchInterval: query => query.state.error || Object.values(query.state.data ?? {}).includes(null)
      ? 60_000 : 600_000,
    retry: 1,
  })
}

export function useTypical(day, enabled = true) {
  return useQuery({
    queryKey: ['typical', day],
    queryFn: () => fetchTypical(day),
    staleTime: 60 * 60 * 1000,
    enabled,
  })
}
