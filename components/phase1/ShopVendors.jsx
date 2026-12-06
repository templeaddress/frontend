'use client'

// Portal Admin: shop vendor setup (previously Django Admin only). The bank account number is write-only;
// the server stores it encrypted and returns only the last four digits.
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { clientApi } from '@/lib/client-api'
import StaffShell from './StaffShell'
import { useStaffQuery } from './StaffData'
import { StaffNotice, StaffPageHeading } from './StaffUI'

const blankFields = ['listing_code', 'phone', 'pickup_address', 'split_account_id', 'beneficiary_name', 'ifsc']

function vendorBody(form, editing) {
  const values = Object.fromEntries(new FormData(form))
  const body = {}
  for (const [key, value] of Object.entries(values)) {
    const text = String(value).trim()
    if (key === 'account_number' || key === 'owner_mobile') { if (text) body[key] = text; continue }
    if (key === 'commission_percent') { body[key] = text === '' ? null : text; continue }
    if (key === 'is_active') continue
    if (text || editing || blankFields.includes(key)) body[key] = text
  }
  body.is_active = values.is_active === 'on'
  return body
}

function VendorForm({ vendor, onSaved, label }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true); setError(''); setNotice('')
    try {
      const saved = await clientApi(vendor ? `shop/admin/vendors/${vendor.uuid}` : 'shop/admin/vendors', { method: vendor ? 'PATCH' : 'POST', body: vendorBody(form, Boolean(vendor)) })
      if (!vendor) form.reset()
      setNotice(vendor ? 'Vendor saved.' : `Vendor “${saved.name}” added.`)
      onSaved?.(saved)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  const input = (name, caption, props = {}) => <label className="grid gap-1 text-sm font-medium">{caption}
    <input className="input" name={name} defaultValue={vendor?.[name] ?? ''} {...props}/>
    {props.hint && <span className="text-xs font-normal text-brown-500">{props.hint}</span>}
  </label>
  return <form className="grid gap-4" onSubmit={submit} aria-label={label}>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {input('name', 'Vendor name', { required: true, maxLength: 160 })}
      {input('owner_mobile', vendor ? 'Change owner (mobile)' : 'Owner mobile', { required: !vendor, type: 'tel', placeholder: vendor ? vendor.owner_mobile : '10-digit mobile or +country code', defaultValue: '', hint: 'The owner must already have a TempleAddress account.' })}
      {input('listing_code', 'Temple / festival listing code', { maxLength: 40, placeholder: 'Optional, e.g. T1001' })}
      {input('phone', 'Vendor phone', { type: 'tel', maxLength: 20 })}
      {input('commission_percent', 'Commission %', { type: 'number', min: 0, max: 100, step: '0.01', placeholder: 'Blank = shop default' })}
      {input('split_account_id', 'Gateway split / route account', { maxLength: 120 })}
      <label className="grid gap-1 text-sm font-medium sm:col-span-2 lg:col-span-3">Pickup address
        <textarea className="input" name="pickup_address" rows={2} maxLength={500} defaultValue={vendor?.pickup_address || ''}/>
      </label>
      {input('beneficiary_name', 'Bank beneficiary name', { maxLength: 160 })}
      {input('account_number', vendor?.account_last_four ? `Bank account (ends ${vendor.account_last_four})` : 'Bank account number', { inputMode: 'numeric', pattern: '[0-9]{6,20}', autoComplete: 'off', defaultValue: '', placeholder: vendor?.account_last_four ? 'Leave blank to keep' : '', hint: 'Stored encrypted. Only the last four digits are shown.' })}
      {input('ifsc', 'IFSC', { maxLength: 11, pattern: '[A-Za-z]{4}0[A-Za-z0-9]{6}' })}
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="is_active" defaultChecked={vendor ? vendor.is_active : true}/>Active (products can be sold)</label>
    </div>
    <div><button className="btn-p" disabled={busy}>{busy ? 'Saving…' : label}</button></div>
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  </form>
}

export default function ShopVendors() {
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState('')
  const { data, loading, error, reload } = useStaffQuery(`shop/admin/vendors${query ? `?q=${encodeURIComponent(query)}` : ''}`)
  const rows = data || []
  const current = rows.find(row => row.uuid === editing)
  return <StaffShell>
    <StaffPageHeading eyebrow="Administrator" title="Shop vendors" description="Vendors who sell in the TempleAddress shop: owner, commission, pickup address and settlement bank details."
      action={<button className="btn-p" onClick={() => { setAdding(value => !value); setEditing('') }}><Plus size={16}/>{adding ? 'Close' : 'Add vendor'}</button>}/>
    <StaffNotice error={error}/>
    {adding && <section className="mb-5 rounded-2xl border border-brown-100 bg-white p-5"><h2 className="mb-3 text-lg font-semibold">New vendor</h2>
      <VendorForm label="Add vendor" onSaved={() => { setAdding(false); reload() }}/></section>}
    {current && <section className="mb-5 rounded-2xl border border-brown-100 bg-white p-5"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Edit {current.name}</h2>
      <button className="btn-g" onClick={() => setEditing('')}>Close</button></div>
      <VendorForm key={current.uuid} vendor={current} label="Save vendor" onSaved={reload}/></section>}
    <section className="rounded-2xl border border-brown-100 bg-white p-5">
      <label className="mb-4 flex max-w-md items-center gap-3 text-sm font-medium">Search<input className="input" type="search" defaultValue={query} placeholder="Vendor name"
        onKeyDown={event => { if (event.key === 'Enter') setQuery(event.currentTarget.value.trim()) }} onBlur={event => setQuery(event.currentTarget.value.trim())}/></label>
      {loading && !data ? <p role="status">Loading vendors…</p> : rows.length === 0 ? <p className="text-sm text-brown-500">No vendors yet.</p> :
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{['Vendor', 'Owner', 'Listing', 'Commission', 'Bank', 'Products', 'Status', ''].map(heading => <th key={heading} scope="col" className="p-3">{heading}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.uuid} className="border-t">
            <td className="p-3 font-medium">{row.name}{row.phone && <span className="block text-xs text-brown-500">{row.phone}</span>}</td>
            <td className="p-3">{row.owner_name}<span className="block text-xs text-brown-500">{row.owner_mobile}</span></td>
            <td className="p-3">{row.listing_code || '—'}</td>
            <td className="p-3">{row.commission_percent == null ? 'Default' : `${row.commission_percent}%`}</td>
            <td className="p-3">{row.account_last_four ? `•••• ${row.account_last_four} · ${row.ifsc}` : '—'}</td>
            <td className="p-3">{row.product_count}</td>
            <td className="p-3">{row.is_active ? 'Active' : 'Inactive'}</td>
            <td className="p-3"><button className="btn-g !py-1.5" onClick={() => { setEditing(row.uuid); setAdding(false) }}>Edit</button></td>
          </tr>)}</tbody>
        </table></div>}
    </section>
  </StaffShell>
}
