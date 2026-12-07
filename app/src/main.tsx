import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './styles/index.css'
import App from './App'
import { queryClient } from './lib/queryClient'
import { captureReferralFromUrl } from './lib/referral'

// A referral link (…/signup?ref=CODE) is remembered until onboarding saves it.
captureReferralFromUrl()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
)
