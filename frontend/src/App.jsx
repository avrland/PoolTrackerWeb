import { useLayoutEffect, useRef } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Dashboard from './pages/Dashboard.jsx'
import PoolDetails from './pages/PoolDetails.jsx'
import Layout from './components/Layout.jsx'

export default function App() {
  const location = useLocation()
  const previous = useRef(null)

  useLayoutEffect(() => {
    const { pathname, key, state } = location
    if (pathname === '/') {
      const origin = previous.current?.dashboardKey === key ? previous.current.origin : state?.origin
      if (origin) {
        const tile = document.getElementById(`facility-${origin}`)
        tile?.focus({ preventScroll: true })
        tile?.scrollIntoView?.({ block: 'nearest' })
      }
    } else {
      window.scrollTo(0, 0)
    }
    previous.current = state
  }, [location])

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/pool/:id" element={<PoolDetails />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
