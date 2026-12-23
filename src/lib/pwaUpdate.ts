/**
 * Register the PWA service worker and make long-lived iPad home-screen
 * windows pick up a newly deployed version instead of staying on old assets.
 */
export function registerPwaUpdates(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  window.addEventListener(
    'load',
    () => {
      const baseUrl = import.meta.env.BASE_URL
      const hadController = Boolean(navigator.serviceWorker.controller)
      let refreshing = false

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return
        refreshing = true
        window.location.reload()
      })

      navigator.serviceWorker
        .register(`${baseUrl}sw.js`, { scope: baseUrl })
        .then((registration) => {
          const checkForUpdate = () => {
            if (document.visibilityState !== 'visible') return
            void registration.update().catch(() => {
              // Being offline is expected; the current cached version stays usable.
            })
          }
          document.addEventListener('visibilitychange', checkForUpdate)
          window.addEventListener('focus', checkForUpdate)
          window.setInterval(checkForUpdate, 30 * 60 * 1000)
        })
        .catch(() => {
          // The app remains usable online if service-worker registration fails.
        })
    },
    { once: true }
  )
}
