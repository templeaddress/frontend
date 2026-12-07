'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import ReceiptIdentity from '@/components/ReceiptIdentity'
import { PublicShell } from '@/components/ui'
import ListingReturnLink from '@/components/ListingReturnLink'
import { clientApi, requireAuth } from '@/lib/client-api'

export function InvoiceDocument({ invoice }) {
  const snapshot = invoice.snapshot, currency = snapshot.currency || 'INR'
  const money = value => `${currency} ${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const recipient = snapshot.recipient || { name: snapshot.sponsor?.name || snapshot.buyer, gstin: snapshot.sponsor?.gstin }
  const taxes = snapshot.tax_components?.length ? snapshot.tax_components : snapshot.tax_lines || []
  return <article id="sponsor-invoice" className="rounded-2xl border border-brown-100 bg-white p-6">
    <ReceiptIdentity details={snapshot.branding || {}} title={snapshot.test_invoice ? 'Test GST Invoice' : snapshot.seller?.gstin ? 'GST Tax Invoice' : 'Invoice'} number={invoice.number} numberLabel="Invoice No:"/>
    <p>{snapshot.seller?.name || 'TempleAddress'}</p>
    {snapshot.seller?.address && <p className="whitespace-pre-line text-sm">{snapshot.seller.address}</p>}
    {snapshot.seller?.gstin && <p className="text-sm">GSTIN: {snapshot.seller.gstin}</p>}
    <p className="mt-3 text-sm">Issued {new Date(invoice.issued_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · Order {snapshot.sale_order}</p>
    <p className="mt-4 font-semibold">Billed to: {recipient.name}</p>
    {recipient.address && <p className="whitespace-pre-line text-sm">{recipient.address}</p>}
    {recipient.gstin && <p className="text-sm">Recipient GSTIN: {recipient.gstin}</p>}
    {snapshot.place_of_supply && <p className="text-sm">Place of supply: {snapshot.place_of_supply} ({snapshot.supply_state})</p>}
    {snapshot.listing && <p className="text-sm">For {snapshot.listing} · {snapshot.listing_code}</p>}
    <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr className="border-b"><th scope="col" className="py-2">Description</th><th scope="col">HSN / SAC</th><th scope="col">Qty</th><th scope="col" className="text-right">Unit price</th><th scope="col" className="text-right">Taxable amount</th></tr></thead>
      <tbody>{snapshot.lines.map((line, index) => <tr key={index} className="border-b border-brown-100">
        <td className="py-3 pr-3">{line.description}{line.gst_percent && <small className="block">GST {Number(line.gst_percent)}%</small>}</td><td>{line.classification || '—'}</td><td>{line.quantity || 1} {line.unit}</td><td className="py-3 text-right">{money(line.unit_price ?? line.amount)}</td><td className="py-3 text-right">{money(line.amount)}</td>
      </tr>)}</tbody>
    </table></div>
    <dl className="ml-auto mt-4 max-w-sm space-y-2 text-sm">
      {[['Taxable amount', snapshot.subtotal], ...taxes.map(line => [`${line.tax} ${Number(line.rate_percent)}%`, line.amount]), ['GST total', snapshot.tax_total], ['Total paid', snapshot.total]].map(([label, value], index) =>
        <div key={index} className="flex justify-between gap-4"><dt>{label}</dt><dd className="font-semibold">{money(value)}</dd></div>)}
    </dl>
    <p className="mt-5 break-all text-xs text-brown-500">Payment reference: {snapshot.payment_reference}</p>
    <button className="btn-g mt-5 print:hidden" type="button" onClick={() => window.print()}>Print / save as PDF</button>
    <style jsx global>{`@media print { body * { visibility: hidden; } #sponsor-invoice, #sponsor-invoice * { visibility: visible; } #sponsor-invoice { position: absolute; left: 0; top: 0; width: 100%; border: 0; } #sponsor-invoice button { display: none; } }`}</style>
  </article>
}

export default function SponsorInvoice() {
  const { code } = useParams(), router = useRouter(), [order, setOrder] = useState(null), [error, setError] = useState('')
  useEffect(() => {
    if (!requireAuth(router, `/sponsor/orders/${code}/invoice`)) return
    clientApi(`me/sale-orders/${code}`).then(setOrder).catch(err => setError(err.message))
  }, [router, code])
  return <PublicShell><main className="mx-auto max-w-3xl space-y-5 px-4 py-10"><Link className="text-saffron-700 print:hidden" href={`/sponsor/orders/${code}`}>Back to plan or ad order</Link>{error && <p role="alert">{error}</p>}{order?.invoice ? <><InvoiceDocument invoice={order.invoice}/><ListingReturnLink listing={order.listing}/></> : <p role="status">{order ? 'The invoice is issued after payment is confirmed.' : 'Loading invoice…'}</p>}</main></PublicShell>
}
