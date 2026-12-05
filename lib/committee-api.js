// Festival committee field app: long committee session (separate from the devotee login) and safe retries.

const SESSION_KEY = 'ta-committee-session'
const PENDING_KEY = 'ta-committee-pending'
const BASE = '/api/backend/committee'

const fallback = new Map()
const store = () => {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

function readStorage(storage, key) {
  if (fallback.has(key)) return fallback.get(key)
  try { return storage?.getItem(key) ?? null } catch { return null }
}

function writeStorage(storage, key, value) {
  try {
    if (!storage) throw new Error('Storage unavailable')
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.set(key, value)
  }
}

export function readCommitteeSession(storage = store()) {
  try { return JSON.parse(readStorage(storage, SESSION_KEY) || 'null') } catch { return null }
}

export function saveCommitteeSession(session, storage = store()) {
  writeStorage(storage, SESSION_KEY, JSON.stringify(session))
}

export function clearCommitteeSession(storage = store()) {
  writeStorage(storage, SESSION_KEY, null)
}

export function newKey() {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k${Date.now()}${Math.random().toString(16).slice(2)}`
}

// A form keeps one idempotency key until the server accepts it, so a retry on a weak network never records twice.
export function pendingKey(form, storage = store()) {
  let all = {}
  try { all = JSON.parse(readStorage(storage, PENDING_KEY) || '{}') } catch { all = {} }
  if (!all[form]) {
    all[form] = newKey()
    writeStorage(storage, PENDING_KEY, JSON.stringify(all))
  }
  return all[form]
}

export function settleKey(form, storage = store()) {
  let all = {}
  try { all = JSON.parse(readStorage(storage, PENDING_KEY) || '{}') } catch { all = {} }
  delete all[form]
  writeStorage(storage, PENDING_KEY, JSON.stringify(all))
}

export function formAttempt(values, previous) {
  const fingerprint = JSON.stringify(Object.entries(values).map(([name, value]) => [
    name, typeof value === 'string' ? value : [value.name, value.size, value.lastModified],
  ]))
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, key: newKey() }
}

export function fieldAttempt(scope, fingerprint, storage = store()) {
  const storageKey = `${PENDING_KEY}:${scope}`
  let pending
  try { pending = JSON.parse(readStorage(storage, storageKey) || 'null') } catch { pending = null }
  if (pending && pending.fingerprint !== fingerprint) {
    throw new Error('An earlier save is unconfirmed. Restore the original details and retry, or check the register before discarding the pending save.')
  }
  if (pending) return pending.key
  const key = newKey()
  writeStorage(storage, storageKey, JSON.stringify({ fingerprint, key }))
  return key
}

export function clearFieldAttempt(scope, storage = store()) {
  writeStorage(storage, `${PENDING_KEY}:${scope}`, null)
}

export async function submitField(scope, path, body) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)))
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  const idempotencyKey = fieldAttempt(scope, fingerprint)
  try {
    const result = await committeeApi(path, { method: 'POST', idempotencyKey, body })
    clearFieldAttempt(scope)
    return result
  } catch (error) {
    // A validation rejection is final. A network or server failure could have saved the entry.
    if ([400, 401, 403, 404, 409, 429].includes(error.status)) clearFieldAttempt(scope)
    throw error
  }
}

export function normalizeCommitteePhone(value) {
  const text = String(value ?? '').trim().replace(/[\s()-]/g, '')
  if (!text) return ''
  if (/^\d{10}$/.test(text)) return `+91${text}`
  if (/^\+?[1-9][0-9]{9,14}$/.test(text)) return text.startsWith('+') ? text : `+${text}`
  throw new Error('Enter a 10-digit Indian mobile number or a number with its country code.')
}

export function fixedHeadAmount(head) {
  return Number(head?.default_amount) > 0 ? String(head.default_amount) : ''
}

export function amountAfterHeadChange(amount, nextHead) {
  return fixedHeadAmount(nextHead) ? '' : amount
}

export function sponsorshipAmount(price, share) {
  const [whole, fraction = ''] = String(price).split('.')
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Math.floor((paise * share + 50) / 100) / 100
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
