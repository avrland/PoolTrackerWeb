import { useQuery } from '@tanstack/react-query'
import { fetchTimetable, fetchTypical } from '../services/api.js'

// A paused refresh may still expose a cached result. Never use it
// to confirm a visit. TanStack Query resumes the request on reconnection.
function usePlanningQuery(options) {
  const { data, isError, isLoading, isPaused, refetch } = useQuery(options)
  const unavailable = isError || isPaused
  return { data: unavailable ? undefined : data, isError: unavailable, isLoading, refetch }
}

export function useTimetable(day, enabled = true) {
  return usePlanningQuery({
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
  return usePlanningQuery({
    queryKey: ['typical', day],
    queryFn: () => fetchTypical(day),
    staleTime: 60 * 60 * 1000,
    enabled,
  })
}

/** Reuse today's global query or load one selected date for all facilities. */
export function useVisitData(day, planning) {
  const today = day === planning.now.day
  const future = useTimetable(day, !today)
  const usual = useTypical(day)
  return {
    usual,
    calendars: today ? planning.calendars : future.data ?? {},
    loading: today ? planning.loadingCalendar : future.isLoading,
    retry: today ? planning.refetchCalendar : future.refetch,
  }
}
