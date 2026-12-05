// Festival committee field app: long committee session (separate from the devotee login) and safe retries.

const SESSION_KEY = 'ta-committee-session'
const PENDING_KEY = 'ta-committee-pending'
const BASE = '/api/backend/committee'

const store = () => (typeof window === 'undefined' ? null : window.localStorage)

export function readCommitteeSession(storage = store()) {
  try { return JSON.parse(storage?.getItem(SESSION_KEY) || 'null') } catch { return null }
}

export function saveCommitteeSession(session, storage = store()) {
  storage?.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearCommitteeSession(storage = store()) {
  storage?.removeItem(SESSION_KEY)
}

export function newKey() {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k${Date.now()}${Math.random().toString(16).slice(2)}`
}

// A form keeps one idempotency key until the server accepts it, so a retry on a weak network never records twice.
export function pendingKey(form, storage = store()) {
  let all = {}
  try { all = JSON.parse(storage?.getItem(PENDING_KEY) || '{}') } catch { all = {} }
  if (!all[form]) {
    all[form] = newKey()
    storage?.setItem(PENDING_KEY, JSON.stringify(all))
  }
  return all[form]
}

export function settleKey(form, storage = store()) {
  let all = {}
  try { all = JSON.parse(storage?.getItem(PENDING_KEY) || '{}') } catch { all = {} }
  delete all[form]
  storage?.setItem(PENDING_KEY, JSON.stringify(all))
}

export function errorText(payload, fallback = 'Request failed. Please try again.') {
  const error = payload?.error
  if (!error) return fallback
  const fields = error.fields && typeof error.fields === 'object' ? Object.values(error.fields).flat().filter(Boolean) : []
  return String(fields[0] || error.message || fallback)
}

export async function committeeApi(path, { method = 'GET', body, idempotencyKey, session = readCommitteeSession(), fetchImpl = fetch } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (session?.token) headers.Authorization = `Committee ${session.token}`
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  let response
  try {
    response = await fetchImpl(`${BASE}/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    const error = new Error('No network. Your entry is kept; tap Save again when the signal returns.')
    error.offline = true
    throw error
  }
  const payload = await response.json().catch(() => null)
  if (response.status === 401) clearCommitteeSession()
  if (!response.ok) {
    const error = new Error(errorText(payload))
    error.status = response.status
    throw error
  }
  return payload?.data ?? payload
}

export function rupees(value) {
  const number = Number(value || 0)
  return `₹${number.toLocaleString('en-IN', { minimumFractionDigits: number % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
}

export function headLabel(head) {
  if (!head) return ''
  const name = head.name_ml || head.name_en
  return head.default_amount ? `${name} · ${rupees(head.default_amount)}` : name
}
