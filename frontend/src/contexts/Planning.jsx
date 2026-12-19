import { createContext, useContext, useEffect, useState } from 'react'
import { useTimetable } from '../hooks/useVisitData.js'
import { warsawNow } from '../planning.js'

const Planning = createContext(null)

export function PlanningProvider({ children }) {
  const [now, setNow] = useState(warsawNow)
  useEffect(() => {
    const tick = () => {
      const next = warsawNow()
      setNow(previous => previous.day === next.day && previous.minutes === next.minutes ? previous : next)
    }
    const timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  const timetable = useTimetable(now.day)
  const calendars = timetable.isError ? {} : timetable.data ?? {}
  return (
    <Planning.Provider value={{
      now, calendars, loadingCalendar: timetable.isLoading, refetchCalendar: timetable.refetch,
    }}>
      {children}
    </Planning.Provider>
  )
}

export function usePlanning() {
  return useContext(Planning) ?? { now: warsawNow(), calendars: {} }
}
