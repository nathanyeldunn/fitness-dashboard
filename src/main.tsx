import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initTheme } from './theme/theme'
import { registerSW } from 'virtual:pwa-register'

// An installed iOS PWA is suspended and resumed rather than relaunched, so the
// browser's own update check (which only runs on navigation) can go days without
// firing and leave a stale cached shell in place. Check explicitly on resume and
// hourly; autoUpdate swaps the new worker in and reloads the page.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => void registration.update().catch(() => {})
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
    setInterval(check, 60 * 60 * 1000)
  },
})

initTheme()

if (import.meta.env.DEV && new URLSearchParams(location.search).has('sample')) {
  const { loadSampleData } = await import('./dev/sampleData')
  await loadSampleData()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
