import test from 'node:test'
import assert from 'node:assert/strict'

test('recurring pooja dates include the first date and clamp month ends', async () => {
  const { recurringDates } = await import('./booking-dates.js')
  assert.deepEqual(recurringDates('2026-11-02', 'weekly', 3), ['2026-11-02', '2026-11-09', '2026-11-16'])
  assert.deepEqual(recurringDates('2026-01-31', 'monthly', 3), ['2026-01-31', '2026-02-28', '2026-03-31'])
  assert.deepEqual(recurringDates('2026-12-31', 'daily', 2), ['2026-12-31', '2027-01-01'])
})

test('pooja dates and times read naturally on the booking list', async () => {
  const { displayDate, displayTime } = await import('./booking-dates.js')
  assert.equal(displayDate('2026-12-12'), 'Sat, 12 Dec')
  assert.equal(displayDate('2026-12-12', true), 'Saturday, 12 December 2026')
  assert.equal(displayDate(''), '')
  assert.equal(displayTime('04:00:00'), '4:00 AM')
  assert.equal(displayTime('18:30:00'), '6:30 PM')
  assert.equal(displayTime('12:00'), '12:00 PM')
  assert.equal(displayTime(null), '')
})
