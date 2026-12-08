import test from 'node:test'
import assert from 'node:assert/strict'
import { amountAfterHeadChange, clearFieldAttempt, committeeApi, errorText, fieldAttempt, fixedHeadAmount, formAttempt, headLabel, normalizeCommitteePhone, pendingKey, readCommitteeSession, rupees, saveCommitteeSession, settleKey, sponsorshipAmount } from './committee-api.js'

function memoryStorage() {
  const data = new Map()
  return { getItem: key => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) }
}

test('a form keeps the same idempotency key until it is settled', () => {
  const storage = memoryStorage()
  const first = pendingKey('collection', storage)
  assert.equal(pendingKey('collection', storage), first)
  assert.notEqual(pendingKey('remittance', storage), first)
  settleKey('collection', storage)
  assert.notEqual(pendingKey('collection', storage), first)
})

test('committee session is stored separately and sent as a Committee token', async () => {
  const storage = memoryStorage()
  saveCommitteeSession({ token: 'cs_abc' }, storage)
  assert.equal(readCommitteeSession(storage).token, 'cs_abc')
  let seen
  const fetchImpl = async (url, options) => { seen = { url, options }; return { ok: true, status: 201, json: async () => ({ success: true, data: { number: 'E-000001' } }) } }
  const data = await committeeApi('books/b1/field/collections', { method: 'POST', body: { amount: '751' }, idempotencyKey: 'k1', session: { token: 'cs_abc' }, fetchImpl })
  assert.equal(data.number, 'E-000001')
  assert.equal(seen.url, '/api/backend/committee/books/b1/field/collections')
  assert.equal(seen.options.headers.Authorization, 'Committee cs_abc')
  assert.equal(seen.options.headers['Idempotency-Key'], 'k1')
})

test('network failure is reported as offline so the entry can be retried', async () => {
  await assert.rejects(committeeApi('x', { session: null, fetchImpl: async () => { throw new TypeError('fetch failed') } }), error => error.offline === true)
})

test('field errors prefer the specific message', () => {
  assert.equal(errorText({ error: { message: 'Please correct the highlighted fields.', fields: { receipt_no: ['Receipt 99 is outside token book TB-04 (101–200).'] } } }), 'Receipt 99 is outside token book TB-04 (101–200).')
  assert.equal(errorText(null, 'x'), 'x')
})

test('amounts and deepam heads read naturally', () => {
  assert.equal(rupees('10001'), '₹10,001')
  assert.equal(rupees('751.5'), '₹751.50')
  assert.equal(headLabel({ name_en: 'Deepastambam', name_ml: 'ദീപസ്തംഭം', default_amount: '10001.00' }), 'ദീപസ്തംഭം · ₹10,001')
})

test('an identical file retry keeps the key and replacement file metadata changes it', () => {
  const original = new File(['first'], 'a.png', { lastModified: 100 })
  const same = new File(['first'], 'a.png', { lastModified: 100 })
  const replacement = new File(['other'], 'a.png', { lastModified: 200 })
  const attempt = formAttempt({ amount: '10', attachment: original })
  assert.equal(formAttempt({ amount: '10', attachment: same }, attempt).key, attempt.key)
  assert.notEqual(formAttempt({ amount: '10', attachment: replacement }, attempt).key, attempt.key)
})

test('an edited field submission cannot replace an unconfirmed original', () => {
  for (const storage of [memoryStorage(), {
    getItem() { throw new Error('Blocked') }, setItem() { throw new Error('Blocked') }, removeItem() { throw new Error('Blocked') },
  }]) {
    const scope = 'collector:book:collection'
    const first = fieldAttempt(scope, 'original', storage)
    assert.throws(() => fieldAttempt(scope, 'edited', storage), /earlier save is unconfirmed/)
    assert.equal(fieldAttempt(scope, 'original', storage), first)
    clearFieldAttempt(scope, storage)
    assert.notEqual(fieldAttempt(scope, 'edited', storage), first)
    clearFieldAttempt(scope, storage)
  }
})

test('field phones are normalized to E.164', () => {
  assert.equal(normalizeCommitteePhone('9876543210'), '+919876543210')
  assert.equal(normalizeCommitteePhone('+91 98765-43210'), '+919876543210')
  assert.equal(normalizeCommitteePhone(' +971-50-123-4567 '), '+971501234567')
  assert.equal(normalizeCommitteePhone(' '), '')
  assert.throws(() => normalizeCommitteePhone('98765'), /10-digit/)
})

test('open heads retain the entered amount and fixed heads supply a locked price', () => {
  assert.equal(amountAfterHeadChange('250', { default_amount: null }), '250')
  assert.equal(amountAfterHeadChange('250', { default_amount: '0.00' }), '250')
  assert.equal(amountAfterHeadChange('250', { default_amount: '751.00' }), '')
  assert.equal(fixedHeadAmount({ default_amount: '751.00' }), '751.00')
})

test('sponsorship uses decimal half-up rounding to the nearest paise', () => {
  for (const [price, share, expected] of [
    ['1501.00', 50, '750.50'], ['10.01', 50, '5.01'], ['0.01', 50, '0.01'],
    ['0.03', 50, '0.02'], ['5.50', 50, '2.75'], ['1.05', 100, '1.05'],
  ]) assert.equal(sponsorshipAmount(price, share).toFixed(2), expected)
})
