import { lazy, Suspense } from 'react'

const EyeResetButton = lazy(() => import('./EyeResetButton'))

export default function CosmosEye() {
  return (
    <Suspense fallback={<div className="cosmos-eye-placeholder" aria-hidden="true" />}>
      <EyeResetButton decorative />
    </Suspense>
  )
}
