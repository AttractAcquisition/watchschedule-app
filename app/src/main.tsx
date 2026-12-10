import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './styles/index.css'
import App from './App'
import { queryClient } from './lib/queryClient'
import { resumeMeasurement } from './lib/adMeasurement'
import { captureReferralFromUrl } from './lib/referral'

// A referral link (…/signup?ref=CODE) is remembered until onboarding saves it.
captureReferralFromUrl()
resumeMeasurement()
window.addEventListener('online', resumeMeasurement)
window.addEventListener('pageshow', resumeMeasurement)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeMeasurement()
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
)
