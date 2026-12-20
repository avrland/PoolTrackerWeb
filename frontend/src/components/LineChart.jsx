import { lazy, Suspense } from 'react'
import { ChartSkeleton } from './Skeleton.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'

const ApexLine = lazy(() => import('./ApexLine.jsx'))

export default function LineChart(props) {
  return (
    <ErrorBoundary fallback={
      <div role="alert" className="p-5 text-on-surface-variant">
        Wykres jest niedostępny. Dane możesz odczytać w tabeli poniżej.{' '}
        <button type="button" className="font-semibold text-primary underline" onClick={() => window.location.reload()}>
          Odśwież stronę
        </button>
      </div>
    }>
      <Suspense fallback={<ChartSkeleton />}>
        <ApexLine {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
