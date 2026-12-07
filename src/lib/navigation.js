const NAVIGATION_KEY = '__cosmosNavigation'

export function getNavigationState(state = window.history.state) {
  return state?.[NAVIGATION_KEY] || null
}

export function initializeNavigation(app) {
  const navigation = { app, depth: 0 }
  window.history.replaceState(
    { ...(window.history.state || {}), [NAVIGATION_KEY]: navigation },
    '',
    window.location.href,
  )
  return navigation
}

export function pushNavigationState(changes) {
  const current = getNavigationState() || { app: { page: 'lobby' }, depth: 0 }
  const navigation = {
    ...current,
    ...changes,
    depth: (current.depth || 0) + 1,
  }
  window.history.pushState(
    { ...(window.history.state || {}), [NAVIGATION_KEY]: navigation },
    '',
  )
  return navigation
}

export function replaceNavigationState(changes) {
  const current = getNavigationState() || { app: { page: 'lobby' }, depth: 0 }
  const navigation = { ...current, ...changes }
  window.history.replaceState(
    { ...(window.history.state || {}), [NAVIGATION_KEY]: navigation },
    '',
    window.location.href,
  )
  return navigation
}

export function goBackInApp() {
  const navigation = getNavigationState()
  if (navigation?.depth > 0) window.history.back()
}
