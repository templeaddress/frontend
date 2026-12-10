'use client'

// Special pooja CRUD shared by the vendor panel (own listing) and the staff panel (edit / enable / disable).
import { useCallback, useEffect, useState } from 'react'
import { Field, Input } from '@/components/ui'
import { clientApi } from '@/lib/client-api'
import { specialPoojaBody } from '@/lib/special-pooja'
import { StaffModal } from './StaffUI'

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function SpecialPoojaForm({ value = {}, create = false, allowSchedule = false, busy, onSubmit, onCancel }) {
  const prasadam = value.prasadam_details || {}, home = prasadam.home_delivery || {}
  return <form className="grid gap-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); onSubmit(specialPoojaBody(new FormData(event.currentTarget), { create, allowSchedule })) }}>
    <Field label="Name (English)"><Input name="name_en" required maxLength={255} defaultValue={value.name_en || ''}/></Field>
    <Field label="Name (Malayalam)"><Input name="name_ml" maxLength={255} defaultValue={value.name_ml || ''}/></Field>
    <Field label="Description" className="sm:col-span-2"><textarea name="description_en" className="input" rows={2} defaultValue={value.description_en || ''}/></Field>
    <Field label="Price (₹)"><Input name="price" type="number" min="0.01" step="0.01" required defaultValue={value.price || ''}/></Field>
    <Field label="Book at least (hours ahead)"><Input name="lead_time_hours" type="number" min="0" defaultValue={value.lead_time_hours ?? 8}/></Field>
    <Field label="Default booking slots per day"><Input name="default_capacity" type="number" min="1" max="100000" required defaultValue={value.default_capacity || 10}/></Field>
    {(create || allowSchedule) && <>
      {!create && <p className="text-sm text-brown-600 sm:col-span-2">Enter a date range and time to add daily sessions or update slots for sessions at that time. Leave the schedule blank to edit details only.</p>}
      <Field label="First performance date"><Input name="date" type="date" required={create}/></Field>
      <Field label="Last performance date (optional)"><Input name="last_date" type="date"/></Field>
      <Field label="Daily start time"><Input name="start_time" type="time" required={create}/></Field>
    </>}
    <h3 className="font-semibold sm:col-span-2">Prasadam options</h3>
    <label className="flex items-center gap-2 text-sm"><input name="collection" type="checkbox" defaultChecked={prasadam.collection ?? true}/>Prasadam counter (collect at temple)</label>
    <label className="flex items-center gap-2 text-sm"><input name="delivery_enabled" type="checkbox" defaultChecked={Boolean(home.enabled)}/>Post / courier delivery</label>
    <Field label="Delivery charge per unit (₹)"><Input name="delivery_charge" type="number" min="0" step="0.01" defaultValue={home.charge || '0'}/></Field>
    <Field label="Delivery timeframe"><Input name="delivery_timeframe" defaultValue={home.timeframe || ''}/></Field>
    <Field label="Delivery pincodes (comma separated, blank = all)" className="sm:col-span-2"><Input name="delivery_pincodes" defaultValue={(home.pincodes || []).join(', ')}/></Field>
    <div className="flex gap-2 sm:col-span-2"><button className="btn-p flex-1" disabled={busy}>{create ? 'Create special pooja' : 'Save changes'}</button>{onCancel ? <button type="button" className="btn-g flex-1" onClick={onCancel}>Cancel</button> : null}</div>
  </form>
}

// Vendor panel: list, create (sent to staff review), edit, disable/enable, delete unbooked drafts.
export function VendorSpecialPoojas({ listing }) {
  const base = `me/managed-listings/${listing.uuid}/special-poojas`
  const [rows, setRows] = useState([]), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const load = useCallback(() => clientApi(base).then(setRows).catch(error => setMessage(error.message)), [base])
  useEffect(() => { load() }, [load])
  const run = async (task, done) => { setBusy(true); setMessage(''); try { await task(); setEditing(null); setMessage(done); await load() } catch (error) { setMessage(error.message) } finally { setBusy(false) } }
  const saveSchedule = async (path, method, body) => {
    setBusy(true); setMessage('')
    try {
      await clientApi(path, { method, ...(body ? { body } : {}) })
      setEditing(await clientApi(`${base}/${editing.uuid}`))
      await load()
      setMessage('Schedule updated.')
    } catch (error) { setMessage(Object.values(error.fields || {}).flat()[0] || error.message) }
    finally { setBusy(false) }
  }
  if (listing.listing_type === 'service') return null
  return <section className="mt-10">
    <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Special poojas</h2><button className="btn-p" onClick={() => { setMessage(''); setEditing('new') }}>Add special pooja</button></div>
    {message && !editing ? <p role="status" className="mb-3 rounded-lg bg-amber-50 p-3 text-sm">{message}</p> : null}
    {editing ? <StaffModal wide title={editing === 'new' ? 'Add special pooja' : `Edit ${editing.name_en}`} onClose={() => { if (!busy) setEditing(null) }}>
      {message ? <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm">{message}</p> : null}

      {editing !== 'new' && <details key={editing.uuid} open className="mb-6 border-b border-brown-100 pb-5">
        <summary className="cursor-pointer font-semibold">Daily capacity by date</summary>
        <p className="mt-2 text-sm text-brown-600">Add a session, edit its schedule and capacity, or withdraw it if it has no reservations.</p>
        {(editing.occurrences || []).filter(row => row.status === 'scheduled').map(row => {
          const path = `${base}/${editing.uuid}/occurrences/${row.uuid}`
          return <form key={row.uuid} className="mt-4 grid gap-3 rounded-xl border border-brown-100 p-3 sm:grid-cols-4" onSubmit={event => {
            event.preventDefault()
            const body = Object.fromEntries(new FormData(event.currentTarget))
            saveSchedule(path, 'PATCH', { ...body, end_time: body.end_time || null })
          }}>
            <Field label="Date"><Input name="date" type="date" required defaultValue={row.date}/></Field>
            <Field label="Start time"><Input name="start_time" type="time" step="1" required defaultValue={row.start_time}/></Field>
            <Field label="End time"><Input name="end_time" type="time" step="1" defaultValue={row.end_time || ''}/></Field>
            <Field label="Capacity"><Input name="capacity" type="number" min="1" required defaultValue={row.capacity}/></Field>
            <div className="flex flex-wrap gap-2 sm:col-span-4">
              <button className="btn-g" disabled={busy}>Save occurrence</button>
              <button type="button" className="btn-g" disabled={busy} onClick={() => {
                if (window.confirm('Withdraw this occurrence?')) saveSchedule(path, 'DELETE')
              }}>Withdraw</button>
            </div>
          </form>
        })}
        {!editing.occurrences?.some(row => row.status === 'scheduled') && <p className="mt-2 text-sm">No scheduled sessions.</p>}
        <form className="mt-3 grid gap-3 sm:grid-cols-4" onSubmit={event => {
          event.preventDefault()
          const body = Object.fromEntries(new FormData(event.currentTarget))
          if (!body.end_time) delete body.end_time
          saveSchedule(`${base}/${editing.uuid}/occurrences`, 'POST', body)
        }}>
          <Field label="New date"><Input name="date" type="date" required/></Field>
          <Field label="Start time"><Input name="start_time" type="time" required/></Field>
          <Field label="End time"><Input name="end_time" type="time"/></Field>
          <Field label="Capacity"><Input name="capacity" type="number" min="1" defaultValue={editing.default_capacity || 1} required/></Field>
          <button className="btn-g sm:col-span-4" disabled={busy}>Add occurrence</button>
        </form>
      </details>}
      <SpecialPoojaForm create={editing === 'new'} allowSchedule value={editing === 'new' ? {} : editing} busy={busy} onCancel={() => setEditing(null)}
      onSubmit={body => run(() => editing === 'new' ? clientApi(base, { method: 'POST', body }) : clientApi(`${base}/${editing.uuid}`, { method: 'PATCH', body }), editing === 'new' ? 'Sent to TempleAddress for review.' : 'Saved.')}/>
    </StaffModal> : null}
    <div className="overflow-x-auto rounded-2xl border border-brown-100 bg-white"><table className="w-full text-sm"><thead><tr>{['Special pooja', 'Price', 'Next date', 'Prasadam', 'Status', ''].map(label => <th key={label} className="th">{label}</th>)}</tr></thead><tbody>
      {rows.map(row => <tr key={row.uuid}>
        <td className="td font-semibold">{row.name_en}<div className="text-xs text-brown-500">{row.code}</div></td>
        <td className="td">{money(row.price)}</td>
        <td className="td">{row.occurrences?.find(o => o.status === 'scheduled')?.date || '—'}</td>
        <td className="td">{[row.prasadam_details?.collection ? 'Counter' : null, row.prasadam_details?.home_delivery?.enabled ? 'Post' : null].filter(Boolean).join(' · ') || '—'}</td>
        <td className="td">{row.publication_status}</td>
        <td className="td whitespace-nowrap"><button className="btn-g mr-2" onClick={() => { setMessage(''); setEditing(row) }}>Edit</button>
          {row.publication_status === 'disabled'
            ? <button className="btn-g mr-2" disabled={busy} onClick={() => run(() => clientApi(`${base}/${row.uuid}/enable`, { method: 'POST', body: {} }), 'Enabled.')}>Enable</button>
            : <button className="btn-g mr-2" disabled={busy} onClick={() => run(() => clientApi(`${base}/${row.uuid}`, { method: 'DELETE' }), 'Removed (deleted if never booked, otherwise disabled).')}>{['draft', 'review', 'rejected'].includes(row.publication_status) ? 'Delete' : 'Disable'}</button>}
        </td></tr>)}
      {!rows.length ? <tr><td className="td" colSpan={6}>No special poojas yet.</td></tr> : null}
    </tbody></table></div>
  </section>
}

// Staff panel: edit and enable/disable a special pooja shown in the event detail modal.
export function StaffSpecialPoojaActions({ event, onChanged }) {
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  if (event.kind !== 'special_pooja') return null
  const run = async (task, done) => { setBusy(true); setMessage(''); try { await task(); setEditing(false); setMessage(done); await onChanged?.() } catch (error) { setMessage(error.message) } finally { setBusy(false) } }
  const disabled = event.publication_status === 'disabled'
  return <div className="my-4 rounded-xl border border-brown-100 p-4">
    <div className="flex flex-wrap gap-2"><button className="btn-g" onClick={() => setEditing(value => !value)}>{editing ? 'Close editor' : 'Edit special pooja'}</button>
      <button className="btn-g" disabled={busy} onClick={() => run(() => clientApi(`staff/paid-events/${event.uuid}/${disabled ? 'enable' : 'disable'}`, { method: 'POST', body: {} }), disabled ? 'Enabled.' : 'Disabled. Existing bookings are kept.')}>{disabled ? 'Enable' : 'Disable'}</button></div>
    {message ? <p role="status" className="mt-3 text-sm">{message}</p> : null}
    {editing ? <div className="mt-4"><SpecialPoojaForm value={event} busy={busy} onSubmit={body => run(() => clientApi(`staff/paid-events/${event.uuid}`, { method: 'PATCH', body }), 'Saved.')}/></div> : null}
  </div>
}
