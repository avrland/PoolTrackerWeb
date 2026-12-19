import { POOLS } from './facilities.js'
import { isCount, timeLabel } from './planning.js'

// Preserve the established legend order and series colors on both charts.
const chartPools = ['sport', 'family', 'small', 'ice'].map(id => POOLS.find(p => p.id === id))

/** Match original row indices to real Warsaw times. Empty quarters break the line. */
export function timeline(timestamps, historical = false) {
  const rows = []
  if (!Array.isArray(timestamps)) return rows
  let previous
  timestamps.forEach((value, index) => {
    if (typeof value !== 'string') return
    const time = historical ? value : value.slice(11, 16)
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '06:00') return
    const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
    const slot = minute - minute % 15
    if (previous != null) {
      for (let gap = previous + 15; gap < slot; gap += 15) {
        const label = timeLabel(gap)
        rows.push({ time: label, slot: label, index: null })
      }
    }
    rows.push({ time, slot: timeLabel(slot), index })
    previous = slot
  })
  return rows
}

export function measurement(values, index) {
  const value = index === null ? null : values?.[index]
  return isCount(value) ? value : null
}

/** Build the same series for visual rendering, the accessible table and CSV. */
export function dashboardSeries(data, historical = false) {
  const suffix = historical ? '_stat' : ''
  const rows = timeline(data?.['date' + suffix], historical)
  const series = chartPools.map(({ id, label }) => ({
    name: label,
    data: rows.map(({ index }) => measurement(data[id + suffix], index)),
  }))
  const hasData = series.some(s => s.data.some(isCount))
  return { categories: rows.map(row => row.time), series, hasData }
}
