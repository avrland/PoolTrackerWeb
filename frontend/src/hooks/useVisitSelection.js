import { useMemo, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { usePlanning } from '../contexts/Planning.jsx'
import { timeLabel, visitDays, VISIT_LENGTHS } from '../planning.js'

const MINUTES = 15
const FIRST_SWIM = 6 * 60 + MINUTES
const LAST_SWIM = 21 * 60 + 45
const VISIT_KEYS = ['visit', 'at', 'duration']

function slots(first, last) {
  const options = []
  for (let minute = first; minute <= last; minute += MINUTES) options.push(minute)
  return options
}

const swimStarts = slots(FIRST_SWIM, LAST_SWIM - Math.min(...VISIT_LENGTHS))
const rinkStarts = slots(6 * 60, 24 * 60 - Math.min(...VISIT_LENGTHS))

/** Only pass visit fields to the next facility, never unrelated query parameters. */
export function visitSearch(search) {
  const params = new URLSearchParams(search)
  const visit = new URLSearchParams()
  for (const key of VISIT_KEYS) {
    if (params.has(key)) visit.set(key, params.get(key))
  }
  return visit.size ? '?' + visit : ''
}

/** Keep an explicit visit in the URL. The default detail view follows Warsaw midnight. */
export default function useVisitSelection({ compare = false, ice = false } = {}) {
  const { now } = usePlanning()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const timeInput = useRef(null)
  const dates = useMemo(() => visitDays(now.day), [now.day])
  const choice = dates.find(date => date.day === (params.get('visit') ?? now.day))
  const day = choice?.day ?? now.day
  const when = day === now.day ? now : { ...choice, minutes: 0 }
  const length = VISIT_LENGTHS.find(value => String(value) === (params.get('duration') ?? '60'))
  const duration = length ?? 60
  const options = ice ? rinkStarts : swimStarts
  const start = options.find(value => timeLabel(value) === params.get('at')) ?? null
  const invalid = !choice || !length || (start === null && (params.has('at') || compare)) ||
    (start !== null && (!params.has('visit') || start < when.minutes || start + duration > 1440))

  function update(next) {
    const query = new URLSearchParams(params)
    for (const key of VISIT_KEYS) query.delete(key)
    if (next) {
      const visit = { day, start, duration, ...next }
      if (visit.start !== null || visit.day !== now.day) query.set('visit', visit.day)
      if (visit.start !== null) query.set('at', timeLabel(visit.start))
      if (visit.duration !== 60) query.set('duration', visit.duration)
    }
    setParams(query, { replace: true, state, preventScrollReset: true })
  }

  function nearest() {
    timeInput.current?.focus()
    if (!compare) return update({ day: now.day, start: null })
    const next = Math.max(FIRST_SWIM, Math.ceil(now.minutes / MINUTES) * MINUTES)
    update(next + duration <= LAST_SWIM
      ? { day: now.day, start: next }
      : { day: dates[1].day, start: FIRST_SWIM })
  }

  function chooseStart(minute) {
    // The suggestion button disappears when it is activated.
    timeInput.current?.focus()
    update({ start: minute })
  }

  return {
    compare, open: params.has('visit'), invalid, nearest, update, timeInput, chooseStart,
    dates, when, start, duration, options, search: visitSearch(params),
  }
}
