// Register only the line renderer and the interactions used by the dashboard.
import Chart from 'react-apexcharts/core'
import 'apexcharts/line'
import 'apexcharts/features/legend'
import 'apexcharts/features/keyboard'
import polish from 'apexcharts/dist/locales/pl.json'

export default function ApexLine({ options, ...props }) {
  const chart = { ...options.chart, locales: [polish], defaultLocale: 'pl' }
  return <Chart {...props} options={{ ...options, chart }} />
}
