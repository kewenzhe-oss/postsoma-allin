import { computed, ref, watch } from 'vue'

export const GLOBAL_LOCALE_STORAGE_KEY = 'postsoma_locale_v1'
// Language key written by the old standalone Decision Guide; still read as a fallback.
export const LEGACY_GUIDE_LOCALE_STORAGE_KEY = 'postsoma_decision_guide_lang'

const SUPPORTED_LOCALES = Object.freeze(['zh-CN', 'en'])

// Regional variants (zh-TW, en-US, ...) map onto the two shipped locales.
const normalizeLocale = (value) => {
  const code = String(value ?? '').toLowerCase()
  if (code === 'zh' || code.startsWith('zh-')) return 'zh-CN'
  if (code === 'en' || code.startsWith('en-')) return 'en'
  return null
}

const readStorageValue = (key) => {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export const getInitialLocale = () => {
  if (typeof window === 'undefined') return 'en'

  const savedLocale = normalizeLocale(readStorageValue(GLOBAL_LOCALE_STORAGE_KEY))
  if (savedLocale) return savedLocale

  const legacyLocale = normalizeLocale(readStorageValue(LEGACY_GUIDE_LOCALE_STORAGE_KEY))
  if (legacyLocale) return legacyLocale

  return String(window.navigator?.language || '').toLowerCase().startsWith('zh')
    ? 'zh-CN'
    : 'en'
}

const localeState = ref(getInitialLocale())

export const locale = computed(() => localeState.value)
export const isZh = computed(() => localeState.value === 'zh-CN')

export const setLocale = (nextLocale) => {
  const normalized = normalizeLocale(nextLocale)
  if (!normalized || !SUPPORTED_LOCALES.includes(normalized)) return false

  localeState.value = normalized
  try {
    window.localStorage.setItem(GLOBAL_LOCALE_STORAGE_KEY, normalized)
  } catch {
    // Language switching remains available in memory when storage is unavailable.
  }
  return true
}

watch(localeState, (nextLocale) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = nextLocale
  }
}, { immediate: true })
