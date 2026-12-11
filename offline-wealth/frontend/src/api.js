const jsonHeaders = { 'Content-Type': 'application/json' }

async function request(path, options = {}) {
  const res = await fetch(path, options)
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(detail || `${res.status} ${res.statusText}`)
  }
  return res.json()
}

export function getConfig() {
  return request('/api/config')
}

export function getNote(noteId = 'default') {
  return request(`/api/notes/${noteId}`)
}

export function putNote(body, noteId = 'default') {
  return request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: jsonHeaders,
    body: JSON.stringify({ body }),
  })
}

export function getSnapshot(params = {}) {
  const q = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== '') q.set(k, v)
  })
  const qs = q.toString()
  return request(`/api/snapshot${qs ? `?${qs}` : ''}`)
}

export function parseNote(body) {
  return request('/api/parse', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ body }),
  })
}

export function drillSnapshot(payload) {
  return request('/api/snapshot/drill', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(payload),
  })
}

export function seedSim(payload) {
  return request('/api/sim/seed', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(payload),
  })
}

export function subscribeEvents(onEvent) {
  const source = new EventSource('/api/events')
  const handler = (ev) => {
    try {
      onEvent(JSON.parse(ev.data))
    } catch {
      /* ignore malformed */
    }
  }
  source.addEventListener('snapshot', handler)
  source.addEventListener('hello', handler)
  source.addEventListener('ping', handler)
  source.onerror = () => {
    onEvent({ type: 'error' })
  }
  return () => source.close()
}
