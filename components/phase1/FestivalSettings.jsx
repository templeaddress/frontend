'use client'

// Festival committee Settings: five tabs. Existing sections (receipt branding, payment collection, team, subscription,
// beneficiary KYC and settlement bank account) are kept and grouped; Permissions & compliance is added later.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Power } from 'lucide-react'
import { clientApi } from '@/lib/client-api'
import FestivalPermissions from './FestivalPermissions'
import ReceiptBrandingSettings from './ReceiptBrandingSettings'
import { StaffNotice, StaffStatus, titleCase } from './StaffUI'
import { VendorCard, VendorLoad, useVendorAction, useVendorQuery } from './VendorUI'
import { VendorFinancialProfile } from './VendorWorkspace'

const TABS = ['Listing & festival status', 'Committee', 'Payments', 'Documents (KYC)', 'Permissions']

const FESTIVAL_OPTIONS = {
  status: ['Festival status', [['upcoming', 'Upcoming'], ['bookings_open', 'Bookings open'], ['ongoing', 'Ongoing'], ['completed', 'Completed']], 'Where the festival is in its own timeline'],
  type: ['Festival type', [['annual_utsavam', 'Annual utsavam'], ['pooram', 'Pooram'], ['perunnal', 'Perunnal'], ['other', 'Other']]],
  footfall: ['Expected daily footfall', [['under_500', 'Under 500'], ['500_2000', '500 – 2,000'], ['2000_10000', '2,000 – 10,000'], ['above_10000', 'Above 10,000']]],
  language: ['Language of announcements', [['ml', 'Malayalam'], ['en', 'English'], ['ml_en', 'Malayalam + English']]],
}

const DOCUMENTS = [
  ['registration_letter', 'Committee registration / resolution letter'],
  ['convenor_id', 'Convenor ID proof (Aadhaar / PAN)'],
  ['bank_proof', 'Bank account proof'],
  ['platform_agreement', 'Signed TempleAddress platform agreement'],
]
const DOCUMENT_STATUS = { submitted: ['Pending review', 'bg-amber-50 text-amber-800'], verified: ['Verified by staff', 'bg-emerald-50 text-emerald-800'], rejected: ['Rejected', 'bg-red-50 text-red-800'] }

function ListingStatusCard({ listing, status, manage, reload }) {
  const action = useVendorAction()
  const path = `vendor/listings/${listing.uuid}/listing-status`
  const live = status.publication_status === 'published'
  function change(kind) {
    const reason = kind === 'disable' ? window.prompt('Disable the public festival page? Optionally say why (kept for your records).', '') : ''
    if (reason === null) return
    if (kind === 'enable' && !window.confirm('Enable the public festival page again?')) return
    action.run(() => clientApi(path, { method: 'POST', body: { action: kind, reason } }), kind === 'disable' ? 'Listing disabled.' : 'Listing enabled.', reload)
  }
  return <VendorCard>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">Listing status <StaffStatus value={status.publication_status}/></h2>
        <p className="text-sm text-brown-600">Turns the public festival page on or off. Disabling hides it from search and search engines; existing bookings are unaffected.</p>
        {status.disabled_reason && <p className="mt-1 text-sm text-brown-500">Reason: {status.disabled_reason}</p>}
        {status.disabled_by_staff && <p className="mt-1 text-sm text-red-800">This listing was disabled by TempleAddress staff. Contact support to enable it.</p>}
      </div>
      {manage && (status.can_disable || status.can_enable) && <button type="button" className={live ? 'btn-g text-red-700' : 'btn-p'} disabled={action.busy} onClick={() => change(live ? 'disable' : 'enable')}>
        <Power size={16} aria-hidden="true"/>{live ? 'Disable listing' : 'Enable listing'}</button>}
    </div>
    <StaffNotice error={action.error}/><StaffNotice>{action.notice}</StaffNotice>
  </VendorCard>
}

function FestivalStatusForm({ listing, festival, manage, reload }) {
  const action = useVendorAction()
  function save(event) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    action.run(() => clientApi(`vendor/listings/${listing.uuid}/festival-profile`, { method: 'PATCH', body }), 'Festival details saved.', reload)
  }
  return <VendorCard><form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
    <h2 className="text-lg font-semibold sm:col-span-2">Festival status</h2>
    {Object.entries(FESTIVAL_OPTIONS).map(([name, [label, options, hint]]) => <label key={name} className="grid content-start gap-1.5 text-sm font-semibold">
      {label}
      <select className="input" name={name} defaultValue={festival[name]} disabled={!manage}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
      {hint && <span className="text-xs font-normal text-brown-500">{hint}</span>}
    </label>)}
    <StaffNotice error={action.error}/><StaffNotice>{action.notice}</StaffNotice>
    {manage && <div className="sm:col-span-2"><button className="btn-p" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save'}</button></div>}
  </form></VendorCard>
}

function CommitteeMembers({ team, base }) {
  return <VendorCard>
    <h2 className="text-lg font-semibold">Committee members &amp; access</h2>
    <p className="mb-3 text-sm text-brown-600">Festival committees change every year — give access by role, not by phone number.</p>
    <div className="overflow-x-auto rounded-xl bg-brown-50"><table className="w-full text-left text-sm">
      <thead><tr><th className="p-3">Name</th><th className="p-3">WhatsApp</th><th className="p-3">Role</th></tr></thead>
      <tbody>{team.map((row, index) => <tr key={index} className="border-t border-white bg-white">
        <td className="p-3">{row.name}</td><td className="p-3">{row.mobile || '—'}</td><td className="p-3">{titleCase(row.role)}</td></tr>)}
        {!team.length && <tr><td className="p-3 text-brown-500" colSpan={3}>No committee members yet.</td></tr>}</tbody>
    </table></div>
    <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm">Treasurers, accountants and field collectors for the event book are managed in <Link className="underline" href={`${base}/committee`}>Committee workspace → Members</Link>.</p>
  </VendorCard>
}

function DocumentsKyc({ listing, manage }) {
  const state = useVendorQuery(`me/listings/${listing.uuid}/documents`)
  const action = useVendorAction()
  const rows = Array.isArray(state.data) ? state.data : []
  const latest = kind => rows.filter(row => row.kind === kind).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
  function upload(event) {
    event.preventDefault()
    const form = event.currentTarget
    const body = new FormData(form)
    if (!body.get('file')?.size) return
    action.run(() => clientApi(`me/listings/${listing.uuid}/documents`, { method: 'POST', body }), 'Document submitted for staff verification.', () => { form.reset(); state.reload() })
  }
  return <VendorCard>
    <h2 className="text-lg font-semibold">Documents &amp; KYC agreement</h2>
    <p className="mb-4 text-sm text-brown-600">These identify the committee and authorise it to collect payments on TempleAddress. <strong>Staff verify every document before the listing can go live.</strong></p>
    <VendorLoad state={state}/>
    <div className="grid gap-4 md:grid-cols-2">{DOCUMENTS.map(([kind, label]) => {
      const row = latest(kind)
      const [text, tone] = DOCUMENT_STATUS[row?.review_status] || ['Not uploaded', 'bg-stone-100 text-stone-700']
      return <form key={kind} onSubmit={upload} className="rounded-xl border border-brown-100 p-4">
        <input type="hidden" name="kind" value={kind}/>
        <div className="mb-2 flex items-start justify-between gap-2"><h3 className="font-semibold">{label}</h3><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${tone}`}>{text}</span></div>
        {row?.review_status === 'rejected' && row.review_note && <p className="mb-2 text-sm text-red-800">{row.review_note}</p>}
        {manage && <div className="flex flex-wrap items-center gap-2"><input className="max-w-full text-sm" type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp"/>
          <button className="btn-g !py-1.5" disabled={action.busy}>{row ? 'Replace' : 'Upload'}</button></div>}
      </form>
    })}</div>
    <StaffNotice error={action.error}/><StaffNotice>{action.notice}</StaffNotice>
    <p className="mt-3 text-xs text-brown-500">PDF, JPG, PNG or WebP up to 10 MB.</p>
  </VendorCard>
}

export default function FestivalSettings({ listing, manage, data, base, reload, payment, subscription }) {
  const [tab, setTab] = useState(TABS[0])
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab')
    if (TABS.includes(requested)) setTab(requested)
  }, [])
  function choose(next) {
    setTab(next)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', next)
    window.history.replaceState(null, '', url)
  }
  return <div className="space-y-5">
    <nav aria-label="Settings sections" className="flex flex-wrap gap-2">{TABS.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => choose(name)}
      className={tab === name ? 'btn-p' : 'btn-g'}>{name}</button>)}</nav>
    {tab === TABS[0] && <>
      <ListingStatusCard listing={listing} status={data.listing_status} manage={manage} reload={reload}/>
      {manage && <ReceiptBrandingSettings key={listing.uuid} listing={listing}/>}
      <FestivalStatusForm key={JSON.stringify(data.festival)} listing={listing} festival={data.festival} manage={manage} reload={reload}/>
    </>}
    {tab === TABS[1] && <CommitteeMembers team={data.team} base={base}/>}
    {tab === TABS[2] && <>{payment}{subscription}</>}
    {tab === TABS[3] && <>
      <DocumentsKyc listing={listing} manage={manage}/>
      <VendorFinancialProfile listing={listing} manage={manage}/>
    </>}
    {tab === TABS[4] && <FestivalPermissions listing={listing} manage={manage}/>}
  </div>
}
