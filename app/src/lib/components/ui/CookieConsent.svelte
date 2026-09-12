<script lang="ts">
  import { onMount } from 'svelte'
  import CookieConsentBanner from './CookieConsentBanner.svelte'
  import { registerCookieSettingsHandler } from '$lib/utils/cookieSettings'

  let { isLoggedIn = false }: { isLoggedIn?: boolean } = $props()

  type Consent = {
    analytics: boolean
    recording: boolean
    timestamp: number
  }

  const STORAGE_KEY = 'cookieConsent'
  const EXPIRY_MS = 6 * 30 * 24 * 60 * 60 * 1000 // roughly six months
  const GA_MEASUREMENT_ID = 'G-F73WHTVP8S'
  const CONTENTSQUARE_HJID = 6764177

  let consent = $state<Consent>({ analytics: false, recording: false, timestamp: 0 })
  let show = $state(false)

  function injectAnalytics() {
    if (window.gtagLoaded) return

    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`
    document.head.appendChild(script)

    function gtagFn(...args: unknown[]) {
      (window.dataLayer = window.dataLayer ?? []).push(args)
    }
    window.gtag = gtagFn
    gtagFn('js', new Date())
    // Explicit cookie_domain on the real prod host skips GA's default 'auto'
    // domain-detection probing, which otherwise logs a benign but noisy
    // "Cookie rejected for invalid domain" console error in Firefox.
    gtagFn('config', GA_MEASUREMENT_ID, {
      cookie_domain: location.hostname === 'jottem.co.uk' ? 'jottem.co.uk' : 'auto',
    })
    window.gtagLoaded = true
  }

  function injectRecording() {
    if (window.csqLoaded) return
    // Skipped on localhost regardless of consent — local dev clicking and
    // every Playwright run hit localhost, and would otherwise burn
    // Contentsquare's session-recording quota on non-real traffic.
    if (location.hostname === 'localhost') return

    const hjFn: NonNullable<Window['hj']> = (...args: unknown[]) => {
      (hjFn.q = hjFn.q ?? []).push(args)
    }
    window.hj = window.hj ?? hjFn
    window._hjSettings = { hjid: CONTENTSQUARE_HJID }
    const script = document.createElement('script')
    script.async = true
    script.src = `https://static.hj.contentsquare.net/c/csq-${CONTENTSQUARE_HJID}.js`
    document.head.appendChild(script)
    window.csqLoaded = true
  }

  function applyConsent() {
    if (consent.analytics) injectAnalytics()
    if (consent.recording) injectRecording()
  }

  function loadConsent() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        show = true
        return
      }
      const data = JSON.parse(raw) as Consent
      if (Date.now() - data.timestamp > EXPIRY_MS) {
        localStorage.removeItem(STORAGE_KEY)
        show = true
        return
      }
      consent = data
      applyConsent()
    } catch {
      show = true
    }
  }

  function saveConsent() {
    consent.timestamp = Date.now()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(consent))
    show = false
    applyConsent()
  }

  function acceptAll() {
    consent.analytics = true
    consent.recording = true
    saveConsent()
  }

  function rejectAll() {
    consent.analytics = false
    consent.recording = false
    saveConsent()
  }

  function openSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) consent = JSON.parse(raw) as Consent
    } catch {
      // Corrupt/unparseable stored value — fall back to whatever `consent` already holds and show the banner anyway.
    }
    show = true
  }

  onMount(() => {
    loadConsent()
    registerCookieSettingsHandler(openSettings)
  })
</script>

{#if show}
  <CookieConsentBanner {isLoggedIn} bind:consent onaccept={acceptAll} onreject={rejectAll} onsave={saveConsent} />
{/if}
