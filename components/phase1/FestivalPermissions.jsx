'use client'

// Permissions & compliance: track every local clearance for a festival year and file the paperwork privately.
import { useState } from 'react'
import { Download, FileText, Trash2 } from 'lucide-react'
import { Field, Input } from '@/components/ui'
import { clientApi } from '@/lib/client-api'
import { StaffModal, StaffNotice, staffDate } from './StaffUI'
import { VendorCard, VendorLoad, useVendorAction, useVendorQuery } from './VendorUI'

const STATUS = {
  pending: ['Not applied yet', 'bg-stone-100 text-stone-700'], applied: ['Applied', 'bg-amber-50 text-amber-800'], granted: ['Granted', 'bg-emerald-50 text-emerald-800'],
  rejected: ['Refused', 'bg-red-50 text-red-800'], not_required: ['Not required', 'bg-stone-100 text-stone-600'],
}
const REVIEW = { verified: ['Verified by staff', 'bg-emerald-50 text-emerald-800'], rejected: ['Needs changes', 'bg-red-50 text-red-800'] }
const hint = { police: 'Station / SHO permission for the event and procession', fire: 'Fire & rescue NOC for the venue and fireworks', elephant: 'Forest department permission and fitness certificates',
  loudspeaker: 'Police / panchayat licence for mikes and sound systems', ground: 'Consent of the ground or venue owner', electricity: 'KSEB temporary connection or load approval' }
const sizeText = bytes => bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

function Chip({ map, value }) { const [text, tone] = map[value] || [value, 'bg-stone-100']; return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{text}</span> }

function Editor({ row, year, root, manage, onClose, onSaved }) {
  const action = useVendorAction()
  const [files, setFiles] = useState(row.documents)
  async function save(event) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    for (const key of ['applied_on', 'valid_from', 'valid_until']) body[key] ||= null
    await action.run(() => clientApi(root, { method: 'POST', body: { ...body, kind: row.kind, season_year: year } }), 'Saved.', onSaved)
  }
  async function upload(event) {
    event.preventDefault()
    const form = event.currentTarget, body = new FormData(form)
    if (!body.get('file')?.size) return
    await action.run(async () => {
      let uuid = row.uuid
      if (!uuid) uuid = (await clientApi(root, { method: 'POST', body: { kind: row.kind, label: row.label, season_year: year, status: 'applied' } })).uuid
      const doc = await clientApi(`${root}/${uuid}/documents`, { method: 'POST', body })
      setFiles(list => [...list, doc]); row.uuid = uuid; form.reset()
    }, 'Document uploaded.', onSaved)
  }
  async function remove(doc) {
    if (!window.confirm(`Remove ${doc.name}? Staff will have to review again.`)) return
    await action.run(async () => { await clientApi(`${root}/${row.uuid}/documents/${doc.uuid}`, { method: 'DELETE' }); setFiles(list => list.filter(item => item.uuid !== doc.uuid)) }, 'Document removed.', onSaved)
  }
  async function open(doc) {
    await action.run(async () => {
      const blob = await clientApi(`${root}/${row.uuid}/documents/${doc.uuid}`, { responseType: 'blob' })
      const url = URL.createObjectURL(blob), link = document.createElement('a')
      link.href = url; link.download = doc.name; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }
  return <StaffModal wide title={`${row.label || row.kind_label} · ${year}`} onClose={() => { if (!action.busy) onClose() }}>
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      <Field label="Status"><select className="input" name="status" defaultValue={row.status} disabled={!manage}>{Object.entries(STATUS).map(([value, [text]]) => <option key={value} value={value}>{text}</option>)}</select></Field>
      <Field label="Issuing authority"><Input name="authority" maxLength={160} defaultValue={row.authority} disabled={!manage} placeholder="e.g. Mannarkkad Police Station"/></Field>
      <Field label="Reference / licence number"><Input name="reference_number" maxLength={80} defaultValue={row.reference_number} disabled={!manage}/></Field>
      <Field label="Applied on"><Input type="date" name="applied_on" defaultValue={row.applied_on || ''} disabled={!manage}/></Field>
      <Field label="Valid from"><Input type="date" name="valid_from" defaultValue={row.valid_from || ''} disabled={!manage}/></Field>
      <Field label="Valid until"><Input type="date" name="valid_until" defaultValue={row.valid_until || ''} disabled={!manage}/></Field>
      <Field label="Notes" className="sm:col-span-2"><Input name="notes" maxLength={500} defaultValue={row.notes} disabled={!manage} placeholder="Conditions, contact person, follow-ups"/></Field>
      {manage && <div className="sm:col-span-2"><button className="btn-p" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save details'}</button></div>}
    </form>
    <section className="mt-6 border-t border-brown-100 pt-5">
      <h3 className="mb-1 font-semibold">Documents</h3>
      <p className="mb-3 text-xs text-brown-500">Private — only your committee and TempleAddress staff can open these. PDF, JPG, PNG or WebP, up to 10 MB each.</p>
      <ul className="space-y-2">{files.map(doc => <li key={doc.uuid} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brown-50 px-3 py-2 text-sm">
        <span className="flex min-w-0 items-center gap-2"><FileText size={16} aria-hidden="true"/><span className="truncate">{doc.name}</span><span className="text-xs text-brown-500">{sizeText(doc.size)} · {staffDate(doc.uploaded_at, false)}</span></span>
        <span className="flex gap-2"><button type="button" className="btn-g !py-1" disabled={action.busy} onClick={() => open(doc)}><Download size={14}/>View</button>
          {manage && <button type="button" className="btn-g !py-1 text-red-700" aria-label={`Remove ${doc.name}`} disabled={action.busy} onClick={() => remove(doc)}><Trash2 size={14}/></button>}</span></li>)}
        {!files.length && <li className="text-sm text-brown-500">Nothing uploaded yet.</li>}</ul>
      {manage && <form onSubmit={upload} className="mt-3 flex flex-wrap items-center gap-2"><input className="max-w-full text-sm" type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp"/><button className="btn-g" disabled={action.busy}>Upload</button></form>}
    </section>
    <div className="mt-3"><StaffNotice error={action.error}/><StaffNotice>{action.notice}</StaffNotice></div>
    {row.review_note && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Staff feedback: {row.review_note}</p>}
  </StaffModal>
}

export default function FestivalPermissions({ listing, manage }) {
  const [year, setYear] = useState(null), [editing, setEditing] = useState(null), [custom, setCustom] = useState(false)
  const root = `committee/listings/${listing.uuid}/permissions`
  const state = useVendorQuery(`${root}${year ? `?year=${year}` : ''}`), data = state.data
  const action = useVendorAction()
  const rows = data?.rows || []
  async function addCustom(event) {
    event.preventDefault()
    const label = new FormData(event.currentTarget).get('label')
    await action.run(() => clientApi(root, { method: 'POST', body: { kind: 'other', label, season_year: data.year } }), 'Added.', () => { setCustom(false); state.reload() })
  }
  async function removeCustom(row) {
    if (window.confirm(`Delete “${row.label}”?`)) await action.run(() => clientApi(`${root}/${row.uuid}`, { method: 'DELETE' }), 'Deleted.', state.reload)
  }
  return <VendorCard>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Permissions &amp; compliance</h2>
        <p className="text-sm text-brown-600">Track every clearance the festival needs, with the licence details and scanned papers. Each festival year is tracked separately.</p></div>
      {data && <label className="flex items-center gap-2 text-sm font-semibold">Festival year<select className="input !w-auto" value={data.year} onChange={event => setYear(event.target.value)}>{data.years.map(value => <option key={value}>{value}</option>)}</select></label>}
    </div>
    <VendorLoad state={state}/><StaffNotice error={action.error}/>
    {data && <p className="mb-4 text-sm text-brown-600"><strong>{data.summary.granted}</strong> granted · <strong>{data.summary.applied}</strong> applied · {data.summary.total - data.summary.tracked} not started</p>}
    <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-sm">
      <thead className="bg-brown-50"><tr>{['Permission', 'Status', 'Valid until', 'Papers', 'Staff check', ''].map(label => <th key={label} className="p-3 font-medium text-brown-600" scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.uuid || row.kind} className="border-t border-brown-100">
        <td className="p-3"><span className="font-semibold">{row.label || row.kind_label}</span>{hint[row.kind] && <small className="block text-brown-500">{hint[row.kind]}</small>}</td>
        <td className="p-3"><Chip map={STATUS} value={row.status}/></td>
        <td className="p-3">{row.valid_until ? <>{staffDate(row.valid_until, false)}{row.expired ? <small className="block font-semibold text-red-700">Expired</small> : row.expiring_soon && <small className="block font-semibold text-amber-700">Expires soon</small>}</> : '—'}</td>
        <td className="p-3 tabular-nums">{row.documents.length || '—'}</td>
        <td className="p-3">{REVIEW[row.review_status] ? <Chip map={REVIEW} value={row.review_status}/> : <span className="text-brown-400">—</span>}</td>
        <td className="whitespace-nowrap p-3"><button type="button" className="btn-g !py-1.5" onClick={() => setEditing(row)}>{manage ? 'Update' : 'View'}</button>
          {manage && row.kind === 'other' && !row.documents.length && <button type="button" className="ml-2 text-xs text-red-700 underline" onClick={() => removeCustom(row)}>Delete</button>}</td>
      </tr>)}</tbody></table></div>
    {manage && data && (custom
      ? <form onSubmit={addCustom} className="mt-4 flex flex-wrap items-end gap-2"><Field label="Permission name"><Input name="label" required maxLength={120} autoFocus placeholder="e.g. Tent / pandal licence"/></Field><button className="btn-p" disabled={action.busy}>Add</button><button type="button" className="btn-g" onClick={() => setCustom(false)}>Cancel</button></form>
      : <button type="button" className="btn-g mt-4" onClick={() => setCustom(true)}>+ Add another permission</button>)}
    {editing && data && <Editor key={`${editing.kind}-${editing.label}-${data.year}`} row={editing} year={data.year} root={root} manage={manage} onClose={() => setEditing(null)} onSaved={state.reload}/>}
  </VendorCard>
}
