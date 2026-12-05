import test from 'node:test'
import assert from 'node:assert/strict'
import { committeeApi, errorText, headLabel, pendingKey, readCommitteeSession, rupees, saveCommitteeSession, settleKey } from './committee-api.js'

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
