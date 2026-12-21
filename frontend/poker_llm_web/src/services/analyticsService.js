/**
 * PostSoma Poker Lab (poker_lab) - Unified Dual-Engine Telemetry Service
 * GA4 Dual-Track (Global Roll-up + Project Property) & Self-Hosted Umami
 */

import {
  GA_ROLLUP_ID,
  GA_PROJECT_ID,
  GA_PROJECT_NAME,
  GA_COGNITIVE_LAYER,
  UMAMI_WEBSITE_ID,
  UMAMI_SCRIPT_URL,
  CROSS_DOMAIN_LIST,
  isLocalHostname,
  isValidGaId
} from '@/config/analytics'
import { analyticsPath, analyticsReferrer } from './analyticsUrls.js'

let isInitialized = false
let lastTrackedPath = null
let pendingUmamiView = null

function flushUmamiView() {
  if (!pendingUmamiView || typeof window.umami?.track !== 'function') return
  const view = pendingUmamiView
  pendingUmamiView = null
  window.umami.track(defaults => ({ ...defaults, ...view }))
}

export function initAnalytics(router) {
  if (typeof window === 'undefined') return
  if (isLocalHostname(window.location.hostname)) {
    return
  }
  if (isInitialized) return

  const hasRollup = isValidGaId(GA_ROLLUP_ID)
  const hasProject = isValidGaId(GA_PROJECT_ID) && GA_PROJECT_ID !== GA_ROLLUP_ID
  const primaryGaId = hasRollup ? GA_ROLLUP_ID : hasProject ? GA_PROJECT_ID : ''

  if (primaryGaId && !document.getElementById('postsoma-ga4-gtag')) {
    const gtagScript = document.createElement('script')
    gtagScript.id = 'postsoma-ga4-gtag'
    gtagScript.async = true
    gtagScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primaryGaId)}`
    document.head.appendChild(gtagScript)

    window.dataLayer = window.dataLayer || []
    const gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer.push(arguments)
    }
    window.gtag = window.gtag || gtag

    window.gtag('set', 'linker', { domains: CROSS_DOMAIN_LIST })
    window.gtag('js', new Date())
    const origin = window.location.origin
    window.gtag('set', {
      project_name: GA_PROJECT_NAME,
      cognitive_layer: GA_COGNITIVE_LAYER,
      page_location: origin + analyticsPath(window.location.href, origin),
      page_referrer: analyticsReferrer(document.referrer, origin)
    })

    if (hasRollup) {
      window.gtag('config', GA_ROLLUP_ID, {
        project_name: GA_PROJECT_NAME,
        cognitive_layer: GA_COGNITIVE_LAYER,
        send_page_view: false
      })
    }

    if (hasProject) {
      window.gtag('config', GA_PROJECT_ID, {
        project_name: GA_PROJECT_NAME,
        cognitive_layer: GA_COGNITIVE_LAYER,
        send_page_view: false
      })
    }

    // Wait for GA4 to read the incoming linker before cleaning the address bar.
    const incomingLinker = new URLSearchParams(window.location.search).get('_gl')
    if (incomingLinker !== null) {
      window.gtag('get', primaryGaId, 'client_id', (clientId) => {
        if (!clientId) return
        void router.isReady().then(() => {
          const url = new URL(window.location.href)
          if (url.searchParams.get('_gl') !== incomingLinker) return
          url.searchParams.delete('_gl')
          return router.replace(url.pathname + url.search + url.hash)
        }).catch(() => undefined)
      })
    }
  }

  if (UMAMI_WEBSITE_ID && UMAMI_SCRIPT_URL && !document.getElementById('postsoma-umami-script')) {
    window.__postsomaUmamiBeforeSend = (_type, payload) => {
      if (!payload || typeof payload !== 'object') return payload
      const origin = window.location.origin
      return {
        ...payload,
        url: analyticsPath(payload.url, origin),
        referrer: analyticsReferrer(payload.referrer, origin)
      }
    }

    const umamiScript = document.createElement('script')
    umamiScript.id = 'postsoma-umami-script'
    umamiScript.defer = true
    umamiScript.src = UMAMI_SCRIPT_URL
    umamiScript.setAttribute('data-website-id', UMAMI_WEBSITE_ID)
    umamiScript.setAttribute('data-auto-track', 'false')
    umamiScript.setAttribute('data-before-send', '__postsomaUmamiBeforeSend')
    umamiScript.addEventListener('load', flushUmamiView, { once: true })
    document.head.appendChild(umamiScript)
  }

  isInitialized = true
}

export function trackPageView(path, title) {
  if (typeof window === 'undefined') return
  if (isLocalHostname(window.location.hostname)) return

  const origin = window.location.origin
  const safePath = analyticsPath(path, origin)
  if (lastTrackedPath === safePath) return
  const referrer = lastTrackedPath ? origin + lastTrackedPath : analyticsReferrer(document.referrer, origin)
  lastTrackedPath = safePath

  const pageTitle = safePath === '/room/' || safePath === '/other' ? 'POSTSOMA · ALLIN' : title || document.title
  const pageLocation = origin + safePath

  if (typeof window.gtag === 'function') {
    window.gtag('set', { page_location: pageLocation, page_referrer: referrer, page_title: pageTitle })
    window.gtag('event', 'page_view', {
      page_path: safePath,
      page_location: pageLocation,
      page_referrer: referrer,
      page_title: pageTitle,
      project_name: GA_PROJECT_NAME,
      cognitive_layer: GA_COGNITIVE_LAYER
    })
  }

  if (UMAMI_WEBSITE_ID && UMAMI_SCRIPT_URL) {
    pendingUmamiView = { url: safePath, referrer, title: pageTitle }
    flushUmamiView()
  }
}
