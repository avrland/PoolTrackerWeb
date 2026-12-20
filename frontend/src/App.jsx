import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Dashboard from './pages/Dashboard.jsx'
import PoolDetails from './pages/PoolDetails.jsx'
import Layout from './components/Layout.jsx'

const Forecast = lazy(() => import('./pages/Forecast.jsx'))

export default function App() {
  const location = useLocation()
  const previous = useRef(null)

  useLayoutEffect(() => {
    const { pathname, key, state } = location
    const from = previous.current
    previous.current = location
    if (from?.pathname === pathname) return
    window.poolTraffic?.page(pathname)
    if (pathname === '/') {
      const source = from?.state?.dashboardKey === key ? from.state : state
      const origin = source?.origin
      if (origin) {
        const tile = document.getElementById(`${source.comparison ? 'compare' : 'facility'}-${origin}`)
          ?? document.getElementById('compare-toggle')
        tile?.focus({ preventScroll: true })
        tile?.scrollIntoView?.({ block: 'nearest' })
      }
    } else {
      window.scrollTo(0, 0)
    }
  }, [location])

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/pool/:id" element={<PoolDetails />} />
        <Route path="/prognoza-test" element={
          <Suspense fallback={<p>Ładowanie prognoz…</p>}><Forecast /></Suspense>
        } />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
