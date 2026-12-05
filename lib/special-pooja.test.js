import test from 'node:test'
import assert from 'node:assert/strict'
import { specialPoojaBody } from './special-pooja.js'

const form = values => ({ get: key => (key in values ? values[key] : null) })

test('counter collection is sent only when ticked, delivery pincodes are split', () => {
  const body = specialPoojaBody(form({ name_en: 'Homam', price: '1001', collection: 'on', delivery_enabled: 'on', delivery_charge: '60', delivery_pincodes: '682001, 682002' }))
  assert.deepEqual(body.prasadam_details, { collection: true, home_delivery: { enabled: true, charge: '60', timeframe: '', pincodes: ['682001', '682002'] } })
  assert.equal(specialPoojaBody(form({ name_en: 'x', price: '1' })).prasadam_details.collection, false)
})

test('date and start time are sent only when creating', () => {
  const values = form({ name_en: 'x', price: '1', date: '2027-01-15', start_time: '06:00' })
  assert.equal(specialPoojaBody(values).date, undefined)
  assert.equal(specialPoojaBody(values, { create: true }).date, '2027-01-15')
})
