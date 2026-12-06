'use client'

import { Field, Input } from '@/components/ui'
import ReceiptIdentity from '@/components/ReceiptIdentity'
import { clientApi } from '@/lib/client-api'
import { StaffNotice } from './StaffUI'
import { VendorCard, VendorLoad, useVendorAction, useVendorQuery } from './VendorUI'

export default function ReceiptBrandingSettings({ listing }) {
  const path = `me/listings/${listing.uuid}/receipt-branding`
  const state = useVendorQuery(path)
  const action = useVendorAction()
  const configuration = state.data
  function save(event) {
    event.preventDefault()
    const body = new FormData(event.currentTarget)
    if (!body.get('logo')?.size) body.delete('logo')
    action.run(() => clientApi(path, { method: 'PATCH', body }), 'Receipt branding saved.', state.reload)
  }

  return <VendorCard className="mt-5">
    <h2 className="text-lg font-semibold">Receipt branding</h2>
    <p className="mb-4 mt-1 text-sm text-brown-600">Customize the details printed on newly issued receipts. Use contact details that can be shared with devotees.</p>
    <VendorLoad state={state}/><StaffNotice error={action.error}/><StaffNotice>{action.notice}</StaffNotice>
    {configuration && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
        <Field label="Receipt name (English)"><Input name="name_en" defaultValue={configuration.settings.name_en} placeholder={configuration.preview.name_en} maxLength={160}/></Field>
        <Field label="Receipt name (Malayalam)"><Input name="name_ml" defaultValue={configuration.settings.name_ml} placeholder={configuration.preview.name_ml} maxLength={160}/></Field>
        <Field label="Registration number"><Input name="registration_number" defaultValue={configuration.settings.registration_number} maxLength={120}/></Field>
        <Field label="Accent colour"><Input type="color" name="accent_color" defaultValue={configuration.settings.accent_color || '#a24a13'}/></Field>
        <Field label="Receipt address" className="sm:col-span-2"><textarea className="input" name="address" rows={2} defaultValue={configuration.settings.address} placeholder={configuration.preview.address} maxLength={400}/></Field>
        <Field label="Public receipt phone"><Input type="tel" name="phone" defaultValue={configuration.settings.phone} maxLength={40}/></Field>
        <Field label="Public receipt email"><Input type="email" name="email" defaultValue={configuration.settings.email} maxLength={160}/></Field>
        <Field label="Footer message" className="sm:col-span-2"><textarea className="input" name="footer" rows={2} defaultValue={configuration.settings.footer} maxLength={240}/></Field>
        <Field label="Receipt logo" hint="PNG, JPEG or WebP up to 2 MB." className="sm:col-span-2"><Input name="logo" type="file" accept="image/png,image/jpeg,image/webp"/></Field>
        {configuration.settings.logo_id && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input name="remove_logo" type="checkbox" value="true"/>Remove the current logo</label>}
        <div className="sm:col-span-2"><button className="btn-p" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save receipt branding'}</button></div>
      </form>
      <section className="rounded-xl border border-brown-200 bg-brown-50 p-4">
        <p className="mb-4 text-sm font-semibold">Saved receipt preview</p>
        <ReceiptIdentity title="Booking Receipt" details={configuration.preview}/>
        {configuration.preview.footer && <p className="mt-4 whitespace-pre-line text-sm text-brown-600">{configuration.preview.footer}</p>}
      </section>
    </div>}
  </VendorCard>
}
