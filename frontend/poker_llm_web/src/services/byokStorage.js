const PREFERENCES_KEY = 'poker_ai_config'
const LEGACY_SESSION_KEY = 'aiConfig'

export function scrubLegacyByokStorage() {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY)
    if (raw) {
      let parsed = null
      try { parsed = JSON.parse(raw) } catch {}
      const safe = {}
      if (typeof parsed?.provider === 'string') safe.provider = parsed.provider
      if (typeof parsed?.model === 'string') safe.model = parsed.model
      if (Object.keys(safe).length) {
        const preferences = JSON.stringify(safe)
        if (preferences !== raw) localStorage.setItem(PREFERENCES_KEY, preferences)
      } else {
        localStorage.removeItem(PREFERENCES_KEY)
      }
    }
    localStorage.removeItem(LEGACY_SESSION_KEY)
  } catch {}

  try {
    sessionStorage.removeItem(LEGACY_SESSION_KEY)
    sessionStorage.removeItem(PREFERENCES_KEY)
  } catch {}
}
