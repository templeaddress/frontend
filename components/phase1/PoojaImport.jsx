'use client'

import { useState } from 'react'
import { clientApi } from '@/lib/client-api'
import { Field } from '@/components/ui'

const columns = [
  'Pooja name (English)', 'Pooja name (Malayalam)', 'Price (₹)', 'Booking mode',
  'Start time (IST)', 'End time (IST)', 'Daily capacity', 'Booking notice (hours)',
  'Available days', 'Available from', 'Available to', 'Live pooja',
]
const template = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + columns.join(',') + '\r\n')

export default function PoojaImport({ listing, reload }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function upload(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await clientApi(`me/managed-listings/${listing.uuid}/poojas`, {
        method: 'POST',
        body: new FormData(form),
      })
      form.reset()
      setNotice(`Imported ${result.created} ${result.created === 1 ? 'pooja' : 'poojas'}.`)
      try {
        await reload()
      } catch {
        setNotice(current => `${current} Refresh the page to see the updated catalogue.`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <form onSubmit={upload} className="card my-4 space-y-3 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Bulk upload poojas</h3>
      <a href={template} download="pooja-template.csv" className="btn-g">Download CSV template</a>
    </div>
    <p className="text-sm text-brown-600">Upload a UTF-8 CSV or the first sheet of an Excel .xlsx file, up to 500 rows and 1 MB. Each pooja needs an English name and a price. Use YYYY-MM-DD for dates, HH:MM for times, and Every day or comma-separated weekday names.</p>
    <p className="text-sm text-brown-600">New entries are active. Booking mode defaults to Online. Use Display only for offerings that should appear without a Book button. A row error cancels the whole upload.</p>
    <Field label="Pooja catalogue file"><input type="file" name="file" accept=".csv,.xlsx" required disabled={busy}/></Field>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    <div className="flex justify-end"><button className="btn-p" disabled={busy}>{busy ? 'Uploading…' : 'Upload poojas'}</button></div>
  </form>
}
