// One random tab ID, separate from Django authentication. No raw URLs sent.
(() => {
  if (!window.crypto?.randomUUID || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return
  let visit = crypto.randomUUID()
  try {
    visit = sessionStorage.getItem('pt-visit') || visit
    sessionStorage.setItem('pt-visit', visit)
  } catch { /* Storage blocked: count only the current document. */ }

  function source() {
    const tag = new URLSearchParams(location.search).get('utm_source')?.toLowerCase()
    if (tag === 'banner' || tag === 'facebook') return tag
    if (!document.referrer) return 'direct'
    const ref = new URL(document.referrer)
    if (ref.origin === location.origin) return 'internal'
    return /(^|\.)facebook\.com$/.test(ref.hostname) ? 'facebook' : 'external'
  }

  let view, since, elapsed = 0
  function send() {
    fetch('/api/analytics/', {
      method: 'POST', credentials: 'omit', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(view),
    }).catch(() => {})
  }

  function page(path) {
    const name = path === '/' ? 'home' : path.match(/^\/pool\/(small|family|sport|ice)\/?$/)?.[1]
    const page = name || (path === '/wrapped/2026/' && 'wrapped')
    if (!page) return
    view = {
      id: crypto.randomUUID(), visit, page, source: view ? 'internal' : source(),
      mobile: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent),
      slides: 0, seconds: 0,
    }
    send()
  }

  function tick(active) {
    const now = performance.now()
    if (since !== undefined) elapsed += now - since
    since = active ? now : undefined
    view.seconds = Math.min(3600, Math.round(elapsed / 1000))
    send()
  }

  window.poolTraffic = { page }
  if (location.pathname === '/wrapped/2026/') {
    page(location.pathname)
    const dialog = document.querySelector('dialog')
    window.poolTraffic.slide = index => {
      view.slides |= 1 << index
      tick(!document.hidden)
    }
    dialog.addEventListener('close', () => tick(false))
    document.addEventListener('visibilitychange', () => {
      if (dialog.open) tick(!document.hidden)
    })
    window.addEventListener('pagehide', () => {
      if (since !== undefined) tick(false)
    })
  }
})()
