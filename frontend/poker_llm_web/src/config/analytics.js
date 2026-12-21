/**
 * PostSoma Poker Lab (poker_lab) - Unified Dual-Engine Telemetry Config
 * Cognitive Layer: Judgment
 * Inventory Source: ~/.config/postsoma/ga4-inventory.json
 */

export const GA_ROLLUP_ID =
  import.meta.env.VITE_GA_ROLLUP_ID || 'G-NZ2V582QTN'

export const GA_PROJECT_ID =
  import.meta.env.VITE_GA_PROJECT_ID ||
  import.meta.env.VITE_GA_ID ||
  'G-W4RG20D3C6'

export const GA_PROJECT_NAME =
  import.meta.env.VITE_GA_PROJECT_NAME || 'poker_lab'

export const GA_COGNITIVE_LAYER =
  import.meta.env.VITE_GA_COGNITIVE_LAYER || 'Judgment'

export const UMAMI_WEBSITE_ID =
  import.meta.env.VITE_UMAMI_WEBSITE_ID ||
  'c2e32422-cfa1-4182-a9e7-1610e352f737'

export const UMAMI_SCRIPT_URL =
  import.meta.env.VITE_UMAMI_SCRIPT_URL ||
  'https://pulse.postsoma-2050.website/pulse.js'

export const CROSS_DOMAIN_LIST = [
  ...new Set([
    'www.205033.xyz',
    '205033.xyz',
    ...(import.meta.env.VITE_GA_LINKER_DOMAINS || '').split(',')
      .map(host => host.trim().toLowerCase())
      .filter(host => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host))
  ])
]

export function isLocalHostname(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local')
  )
}

export function isValidGaId(id) {
  return Boolean(
    id &&
      id !== 'PENDING' &&
      !id.startsWith('G-XXXXXXXX') &&
      id.startsWith('G-')
  )
}
