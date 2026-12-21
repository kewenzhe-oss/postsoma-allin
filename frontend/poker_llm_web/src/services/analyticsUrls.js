export function analyticsPath(value, origin) {
  try {
    const url = new URL(value || '/', origin)
    if (url.origin === origin) {
      if (url.pathname === '/') return '/'
      if (url.pathname === '/about' || url.pathname === '/about/') return '/about/'
      if (url.pathname.startsWith('/room/')) return '/room/'
    }
  } catch {
    // Keep unrecognized or invalid paths out of analytics.
  }
  return '/other'
}

export function analyticsReferrer(value, origin) {
  if (!value) return ''
  try {
    const url = new URL(value, origin)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    return url.origin === origin ? origin + analyticsPath(value, origin) : url.origin + '/'
  } catch {
    return ''
  }
}
