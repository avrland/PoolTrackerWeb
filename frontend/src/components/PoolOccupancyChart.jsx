import { ChartSkeleton } from './Skeleton.jsx'
import { isCount, people } from '../planning.js'
import { measurement, timeline } from '../chartData.js'
import DateNavigator from './DateNavigator.jsx'
import ChartError from './ChartError.jsx'
import { useState } from 'react'
import LineChart from './LineChart.jsx'
import MeasurementTable from './MeasurementTable.jsx'
import { useTheme } from '../contexts/ThemeContext.jsx'
import { chartTheme, hasIsolatedPoints } from './chartTheme.js'

export default function PoolOccupancyChart({ pool, data, isError = false, typical, date, today, selectDate, loading, failed, retry }) {
  const { theme } = useTheme()
  const palette = chartTheme(theme)
  const rows = timeline(data?.date)
  const points = rows.map(({ time, index }) => ({
    x: time, y: measurement(data?.[pool.id], index),
  }))
  const measurementCount = points.filter(({ y }) => y !== null).length
  const [compare, setCompare] = useState(false)
  const past = date && date !== today
  // Use the same quarter-hour bucket as Django without moving a delayed measurement.
  const samples = rows.map(({ time, slot }) => typical?.[time] ?? typical?.[slot])
  const baseline = points.map(({ x }, index) => {
    const sample = samples[index]
    return { x, y: sample?.days >= 2 && isCount(sample.people) ? sample.people : null }
  })
  const available = baseline.some(point => point.y != null)
  const show = compare && available
  const last = baseline.at(-1)
  const difference = last?.y != null && points.at(-1)?.y != null ? points.at(-1).y - last.y : null
  const series = [{ name: pool.label, data: points }]
  if (show) series.push({ name: 'Typowa zajętość', data: baseline })
  const caption = `${pool.label} · liczba osób · ${date ?? 'dzisiaj'}`
  const options = {
    chart: {
      type: 'line',
      accessibility: { enabled: true, description: caption },
      animations: { enabled: false },
      toolbar: { show: false },
      zoom: { enabled: false },
      background: 'transparent',
      foreColor: palette.text,
      fontFamily: 'Inter, system-ui, sans-serif',
    },
    colors: palette.series.slice(0, 2),
    stroke: { curve: 'straight', width: 3, dashArray: show ? [0, 6] : 0 },
    markers: { size: hasIsolatedPoints(series) ? 4 : 0, hover: { size: 5 } },
    xaxis: {
      type: 'category',
      tickAmount: 4,
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: palette.muted, fontSize: '11px' } },
    },
    yaxis: {
      min: 0,
      forceNiceScale: true,
      decimalsInFloat: 0,
      labels: { style: { colors: palette.muted, fontSize: '11px' } },
    },
    legend: { show },
    dataLabels: { enabled: false },
    tooltip: {
      theme,
      x: { formatter: (value, { dataPointIndex }) => points[dataPointIndex]?.x ?? value },
      y: { formatter: value => value == null ? 'Brak pomiaru' : `${value} os.` },
    },
    grid: { borderColor: palette.grid, strokeDashArray: 4 },
  }

  return (
    <section aria-label={`${past ? date : 'Dzisiejsze obłożenie'}: ${pool.label}`} className="min-w-0 bg-surface-container-lowest border border-outline-variant rounded-xl p-stack-md shadow-md">
      <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold">Wykres obłożenia – {past ? date.split('-').reverse().join('.') : 'Dzisiaj'}</h3>
      {selectDate && <div className="flex flex-wrap gap-3 items-center mt-3">
        {date && <DateNavigator date={date} today={today} selectDate={selectDate} />}
        {available && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />
          Pokaż typową zajętość
        </label>}
      </div>}
      <p className="text-body-sm text-on-surface-variant mt-1">Liczba osób w ciągu dnia</p>
      {isError && measurementCount > 0 && <p role="status" className="text-xs text-on-surface-variant mt-2">Dane nieaktualne</p>}
      <div className="h-[220px] mt-2">
        {loading ? <ChartSkeleton /> : failed ? <ChartError retry={retry} /> : measurementCount > 0 ? (
          <LineChart type="line" height={220} options={options} series={series} />
        ) : (
          <div className="h-full flex items-center justify-center text-center text-body-sm text-on-surface-variant">
            {past ? 'Brak danych z wybranego dnia.' : 'Brak danych z bieżącego dnia.'}
          </div>
        )}
      </div>
      {show && <div className="mt-3 text-sm text-on-surface-variant">
        <p>Linia przerywana pokazuje średnią dla tego dnia tygodnia z poprzednich 8 tygodni.</p>
        {difference != null && <p className="font-semibold text-on-surface mt-1">
          {last.x} · {difference === 0 ? 'Tyle samo osób co zwykle' : `${people(difference)} ${difference > 0 ? 'więcej' : 'mniej'} niż zwykle`} · próba z {samples.at(-1).days} dni
        </p>}
      </div>}
      {measurementCount > 0 && !loading && !failed && (
        <MeasurementTable categories={points.map(point => point.x)} series={series}
          caption={caption} filename={`${pool.id}-${date ?? 'dzisiaj'}.csv`} />
      )}
    </section>
  )
}
