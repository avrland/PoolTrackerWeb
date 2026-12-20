import WrappedBanner from '../components/WrappedBanner.jsx'
import FacilityGrid from '../components/FacilityGrid.jsx'
import TodayChart from '../components/TodayChart.jsx'
import HistoricalChart from '../components/HistoricalChart.jsx'
import WeatherCard from '../components/WeatherCard.jsx'
import CountdownCard from '../components/CountdownCard.jsx'
import FacebookCard from '../components/FacebookCard.jsx'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import HowToUse from '../components/HowToUse.jsx'
import FAQ from '../components/FAQ.jsx'
import CurrentStatus from '../components/CurrentStatus.jsx'
import VisitComparison from '../components/VisitComparison.jsx'

export default function Dashboard() {
  return (
    <>
      {/* Hero Section: Header + Facility Cards */}
      <section className="flex flex-col gap-6">
        <WrappedBanner />
        <div className="flex flex-wrap gap-2 justify-between items-end pb-2 border-b border-surface-variant/50">
          <h2 className="font-headline-lg-mobile md:text-3xl text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-on-surface to-on-surface/70 tracking-tight">
            Stan zajętości obiektów BOSiR
          </h2>
          <CurrentStatus className="flex min-w-0" />
        </div>

        <ErrorBoundary>
          <FacilityGrid />
        </ErrorBoundary>
        <ErrorBoundary>
          <VisitComparison />
        </ErrorBoundary>
      </section>

      {/* Today Chart Section */}
      <section className="flex flex-col gap-stack-lg">
        <div className="glass-panel p-5 md:p-8 flex flex-col gap-6">
          <ErrorBoundary>
            <TodayChart />
          </ErrorBoundary>
        </div>
      </section>

      {/* Historical Data Section */}
      <section className="glass-panel p-5 md:p-8 flex flex-col gap-5">
        <ErrorBoundary>
          <HistoricalChart />
        </ErrorBoundary>
      </section>

      {/* Secondary Info Row */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-stack-md">
        <ErrorBoundary>
          <WeatherCard />
        </ErrorBoundary>
        <ErrorBoundary>
          <CountdownCard />
        </ErrorBoundary>
        <ErrorBoundary>
          <FacebookCard />
        </ErrorBoundary>
      </section>

      {/* How to Use & FAQ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-stack-lg">
        <HowToUse />
        <FAQ />
      </div>
    </>
  )
}
