import { createContext, useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchTimetable } from '../services/api.js'
import { warsawNow } from '../planning.js'

const Planning = createContext(null)

export function PlanningProvider({ children }) {
  const [now, setNow] = useState(warsawNow)
  useEffect(() => {
    const tick = () => setNow(warsawNow())
    const timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  const timetable = useQuery({
    queryKey: ['calendar', now.day], queryFn: fetchTimetable,
    staleTime: 600000, refetchInterval: 600000, retry: 1,
  })
  const calendars = timetable.isError ? {} : timetable.data ?? {}
  return <Planning.Provider value={{ now, calendars, loadingCalendar: timetable.isLoading }}>{children}</Planning.Provider>
}

export function usePlanning() {
  return useContext(Planning) ?? { now: warsawNow(), calendars: {} }
}
