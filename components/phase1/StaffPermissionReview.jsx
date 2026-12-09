'use client'

// Staff view of a festival committee's permission paperwork: open the files, verify or send back with a reason.
import { useEffect, useState } from 'react'
import { clientApi } from '@/lib/client-api'
import { StaffNotice, StaffStatus, staffDate } from './StaffUI'

export default function StaffPermissionReview({ listing }) {
  const root = `committee/listings/${listing.uuid}/permissions`
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const load = year => clientApi(`${root}${year ? `?year=${year}` : ''}`).then(setData).catch(failure => setError(failure.message))
  useEffect(() => { load() }, [root]) // eslint-disable-line react-hooks/exhaustive-deps
  async function run(work) { setBusy(true); setError(''); try { await work(); await load(data?.year) } catch (failure) { setError(failure.message) } finally { setBusy(false) } }
  const open = (row, doc) => run(async () => {
    const blob = await clientApi(`${root}/${row.uuid}/documents/${doc.uuid}`, { responseType: 'blob' })
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = doc.name; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  const review = (row, status) => {
    const reason = status === 'rejected' ? window.prompt('What should the committee fix?') : ''
    if (status === 'rejected' && !reason) return
    run(() => clientApi(`committee/staff/permissions/${row.uuid}/review`, { method: 'POST', body: { status, reason } }))
  }
  const rows = (data?.rows || []).filter(row => row.uuid)
  return <section className="mt-5 space-y-3 border-t pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xl font-semibold">Festival permissions</h3>
      {data && <select aria-label="Festival year" className="input !w-auto" value={data.year} onChange={event => load(event.target.value)}>{data.years.map(value => <option key={value}>{value}</option>)}</select>}</div>
    <StaffNotice error={error}/>
    {data && !rows.length && <p className="text-sm text-brown-500">The committee has not recorded any permissions for {data.year}.</p>}
    {rows.map(row => <div key={row.uuid} className="rounded-xl border border-brown-100 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><b>{row.label || row.kind_label}</b><span className="flex gap-2"><StaffStatus value={row.status}/>{row.review_status !== 'unreviewed' && <StaffStatus value={row.review_status}/>}</span></div>
      <p className="mt-1 text-brown-600">{[row.authority, row.reference_number && `Ref ${row.reference_number}`, row.valid_until && `valid until ${staffDate(row.valid_until, false)}`].filter(Boolean).join(' · ') || 'No details entered.'}{row.expired && <b className="text-red-700"> · Expired</b>}</p>
      {row.review_note && <p className="mt-1 text-brown-500">Note: {row.review_note}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">{row.documents.map(doc => <button key={doc.uuid} type="button" className="btn-g !py-1" disabled={busy} onClick={() => open(row, doc)}>{doc.name}</button>)}
        {!row.documents.length && <span className="text-brown-500">No documents.</span>}
        {row.documents.length > 0 && <><button type="button" className="btn-p !py-1" disabled={busy} onClick={() => review(row, 'verified')}>Verify</button><button type="button" className="btn-g !py-1" disabled={busy} onClick={() => review(row, 'rejected')}>Send back</button></>}</div>
    </div>)}
  </section>
}
