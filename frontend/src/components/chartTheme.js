// ApexCharts needs concrete colors for SVG strokes and tooltip/legend options.
export function chartTheme(theme) {
  return theme === 'dark' ? {
    text: '#c1c6d6', muted: '#8b90a0', grid: '#414754',
    series: ['#60a5fa', '#fb923c', '#34d399', '#c084fc'],
  } : {
    text: '#424655', muted: '#656b7d', grid: '#e1e2ee',
    series: ['#0D6EFD', '#c05200', '#008764', '#9333ea'],
  }
}

/** Draw dots when a real value has no adjacent point to draw a line to. */
export function hasIsolatedPoints(series) {
  const missing = point => point == null || (typeof point === 'object' && point.y == null)
  return series.some(line => line.data.some((point, i, data) =>
    !missing(point) && missing(data[i - 1]) && missing(data[i + 1])))
}

/** Shared time and occupancy formatting for the two multi-facility charts. */
export function dashboardOptions(categories, theme, description, series, percent = false) {
  const palette = chartTheme(theme)
  const fontFamily = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif'
  const axisStyle = { fontSize: '11px', colors: palette.muted }
  const yaxis = { min: 0, decimalsInFloat: 0, labels: { style: axisStyle } }
  if (percent) {
    const peak = Math.max(100, ...series.flatMap(line => line.data))
    yaxis.max = Math.ceil(peak / 20) * 20
    yaxis.labels.formatter = value => `${Math.round(value)}%`
  }
  return {
    chart: {
      type: 'line', toolbar: { show: false }, zoom: { enabled: false },
      animations: { enabled: false }, background: 'transparent', foreColor: palette.text, fontFamily,
      accessibility: { enabled: true, description },
    },
    stroke: { curve: 'straight', width: 3 },
    markers: { size: hasIsolatedPoints(series) ? 3 : 0, hover: { size: 5 } },
    xaxis: {
      categories, tickAmount: 6,
      axisBorder: { show: false }, axisTicks: { show: false },
      labels: { rotate: 0, hideOverlappingLabels: true, style: axisStyle },
    },
    responsive: [{ breakpoint: 450, options: { xaxis: { tickAmount: 3 } } }],
    yaxis,
    legend: {
      labels: { colors: palette.text },
      position: 'bottom', horizontalAlign: 'center',
      fontSize: '12px', fontFamily, fontWeight: 600,
      itemMargin: { horizontal: 8, vertical: 4 },
    },
    colors: palette.series,
    tooltip: {
      x: { formatter: (value, { dataPointIndex }) => categories[dataPointIndex] ?? value },
      y: { formatter: value => value == null ? 'Brak pomiaru' : `${value}${percent ? '%' : ' os.'}` },
      theme,
    },
    dataLabels: { enabled: false },
    grid: { borderColor: palette.grid, strokeDashArray: 4, padding: { left: 8, right: 8 } },
  }
}
