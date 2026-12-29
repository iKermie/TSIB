import { useEffect, useState } from 'react'

// Subtle mobile-only "Install App" helper for the PWA.
// - Hidden when already running as an installed app (standalone) or after dismissal (localStorage).
// - Android/Chrome: uses the native beforeinstallprompt flow.
// - iOS Safari: shows a one-line "Tap Share → Add to Home Screen" tip.

const DISMISS_KEY = 'stack_install_banner_dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandalone(): boolean {
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true
    if (window.matchMedia('(display-mode: minimal-ui)').matches) return true
  } catch { /* ignore */ }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function isMobileViewport(): boolean {
  try {
    return window.matchMedia('(max-width: 820px)').matches
  } catch {
    return window.innerWidth <= 820
  }
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent || ''
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (!iOS) return false
  // Other iOS browsers (Chrome, Firefox, Edge, Opera) don't offer Add to Home Screen from Safari's Share sheet.
  return !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua)
}

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function InstallAppBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [dismissed, setDismissed] = useState<boolean>(() => wasDismissed())
  const [standalone, setStandalone] = useState<boolean>(() => isStandalone())
  const [mobile, setMobile] = useState<boolean>(() => isMobileViewport())
  const [iosTip] = useState<boolean>(() => isIosSafari())
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setDeferred(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    const onResize = () => setMobile(isMobileViewport())
    let mq: MediaQueryList | null = null
    try {
      mq = window.matchMedia('(display-mode: standalone)')
      mq.addEventListener('change', () => setStandalone(isStandalone()))
    } catch { /* ignore */ }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  function dismiss() {
    setDismissed(true)
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* ignore */ }
  }

  async function install() {
    if (!deferred) return
    try {
      await deferred.prompt()
      const choice = await deferred.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
      else dismiss()
    } catch { /* ignore */ }
    setDeferred(null)
  }

  if (dismissed || standalone || installed || !mobile) return null

  // iOS never fires beforeinstallprompt; always show the Share → Add to Home Screen tip there.
  const showIos = iosTip
  const showAndroid = !showIos && !!deferred
  if (!showAndroid && !showIos) return null

  return (
    <div className="install-app-banner" role="region" aria-label="Install THE STACK app">
      <img className="install-app-icon" src="/icons/icon-192.png" alt="" width={36} height={36} />
      <div className="install-app-copy">
        <strong>Install App</strong>
        {showIos ? (
          <span>Tap Share → Add to Home Screen</span>
        ) : (
          <span>Add THE STACK to your home screen</span>
        )}
      </div>
      {showAndroid && (
        <button type="button" className="install-app-btn" onClick={install}>Install</button>
      )}
      <button type="button" className="install-app-close" onClick={dismiss} aria-label="Dismiss install prompt">×</button>
    </div>
  )
}
