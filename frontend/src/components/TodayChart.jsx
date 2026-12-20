import { useState } from 'react'
import { useTheme } from '../contexts/ThemeContext.jsx'
import { usePlanning } from '../contexts/Planning.jsx'
import { dashboardOptions } from './chartTheme.js'
import { dashboardSeries } from '../chartData.js'
import LineChart from './LineChart.jsx'
import MeasurementTable from './MeasurementTable.jsx'
import ChartUnits from './ChartUnits.jsx'
import useDailySeries from '../hooks/useDailySeries.js'
import DateNavigator from './DateNavigator.jsx'
import ChartError from './ChartError.jsx'
import useCurrentData from '../hooks/useCurrentData.js'
import { ChartSkeleton } from './Skeleton.jsx'

function formatDatePL(dateStr) {
  return new Intl.DateTimeFormat('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(dateStr + 'T12:00:00'))
}

export default function TodayChart() {
  const { theme } = useTheme()
  const { now } = usePlanning()
  const current = useCurrentData()
  const [percent, setPercent] = useState(false)
  const { data, date, past, selectDate, loading, failed, stale, retry } = useDailySeries(now.day, current)
  const { categories, series, hasData } = dashboardSeries(data, { percent })
  const title = percent ? 'Zajętość w % pojemności' : 'Liczba osób'
  const caption = `${title} · ${formatDatePL(date)}`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <h3 className="font-headline-sm text-lg text-on-surface font-semibold">
          {title}
          <span className="block text-sm font-medium text-on-surface-variant" aria-live="polite">
            {past ? formatDatePL(date) : 'Dzisiaj'}
          </span>
        </h3>
        <ChartUnits label="Jednostka wykresu dnia" percent={percent} onChange={setPercent} />
        <DateNavigator date={date} today={now.day} selectDate={selectDate} />
      </div>
      <div className="w-full h-[320px] mt-2" aria-busy={loading}>
        {loading ? <ChartSkeleton /> : failed ? <ChartError retry={retry} /> : !hasData ? (
          <div className="text-on-surface-variant text-center p-8 border border-dashed border-outline-variant/50 rounded-2xl">
            Brak danych z wybranego dnia.
          </div>
        ) : (
          <div className="h-full relative">
            {stale && <span role="status" className="absolute top-0 right-0 z-10 text-xs text-on-surface-variant">Dane nieaktualne</span>}
            <LineChart key={String(percent)} type="line" height="100%"
              options={dashboardOptions(categories, theme, caption, series, percent)} series={series} />
          </div>
        )}
      </div>
      {hasData && <MeasurementTable categories={categories} series={series}
        percent={percent} caption={caption} filename={`baseny-${date}${percent ? '-procent' : ''}.csv`} />}
    </div>
  )
}
