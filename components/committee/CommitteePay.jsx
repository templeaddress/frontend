'use client'

// Public proforma / receipt page reached from the WhatsApp/SMS link. Payment is confirmed only by the server.
import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import ListingReturnLink from '@/components/ListingReturnLink'
import ReceiptIdentity from '@/components/ReceiptIdentity'
import { committeeApi, rupees } from '@/lib/committee-api'
import { loadRazorpay } from '@/lib/razorpay'

function postForm(url, fields) {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = url
  for (const [name, value] of Object.entries(fields || {})) {
    const input = document.createElement('input')
    input.type = 'hidden'; input.name = name; input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}

export default function CommitteePay({ token }) {
  const [invoice, setInvoice] = useState(null)
  const [amount, setAmount] = useState('')
  const [state, setState] = useState({ busy: false, error: '' })
  const [notice, setNotice] = useState('')
  const load = useCallback(() => committeeApi(`public/pay/${token}`, { session: null }).then(data => { setInvoice(data); setAmount(data.balance) }).catch(err => setState({ busy: false, error: err.message })), [token])
  useEffect(() => { load() }, [load])

  const pay = async () => {
    setState({ busy: true, error: '' })
    setNotice('')
    try {
      const checkout = await committeeApi(`public/pay/${token}/checkout`, { method: 'POST', session: null, body: { amount } })
      if (checkout.mock) {
        await committeeApi(`public/pay/${token}/mock-complete`, { method: 'POST', session: null, body: { payment_uuid: checkout.payment_uuid } })
        await load()
      } else if (checkout.provider === 'razorpay') {
        await loadRazorpay()
        const { order_id, key, amount: orderAmount, currency, description } = checkout.client_payload
        const razorpay = new window.Razorpay({
          order_id, key, amount: orderAmount, currency, description,
          name: invoice.committee?.name_en || 'TempleAddress',
          handler: async () => {
            setNotice('Payment submitted. Waiting for Razorpay confirmation…')
            try {
              for (let attempt = 0; attempt < 8; attempt++) {
                const updated = await committeeApi(`public/pay/${token}`, { session: null })
                if (Number(updated.paid) > Number(invoice.paid)) {
                  setInvoice(updated)
                  setAmount(updated.balance)
                  setNotice('')
                  return
                }
                await new Promise(resolve => setTimeout(resolve, 1500))
              }
              setNotice('Payment confirmation is pending. Refresh this page before trying again.')
            } catch {
              setNotice('Payment confirmation is pending. Refresh this page to check the balance.')
            } finally {
              setState({ busy: false, error: '' })
            }
          },
          modal: { ondismiss: () => setState({ busy: false, error: '' }) },
        })
        razorpay.open()
        return
      } else if (checkout.client_payload?.fields) {
        postForm(checkout.checkout_url, checkout.client_payload.fields)
      } else if (checkout.checkout_url) {
        window.location.assign(checkout.checkout_url)
      } else {
        throw new Error('This committee has not finished setting up online payment.')
      }
      setState({ busy: false, error: '' })
    } catch (error) {
      setState({ busy: false, error: error.message })
    }
  }

  if (!invoice) return <main className="mx-auto max-w-md p-6">{state.error ? <p role="alert" className="text-red-700">{state.error}</p> : <p>Loading…</p>}</main>
  const paid = invoice.status === 'paid'
  const branding = { ...invoice.committee, ...invoice.receipt_branding }
  return <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-4 py-6" lang="ml">
    <section className="mt-4 space-y-2 rounded-2xl bg-white p-5 shadow-sm">
      <ReceiptIdentity details={branding} title={paid ? 'രസീത് · Receipt' : 'പ്രൊഫോമ ഇൻവോയ്സ് · Proforma invoice'} number={invoice.number} numberLabel={paid ? 'Receipt No:' : 'Invoice No:'}/>
      <p className="text-sm text-stone-500">{invoice.book}</p>
      {invoice.programme_sponsorship && <p className="text-sm font-semibold">Festival programme sponsorship</p>}
      {invoice.payment_recipient && invoice.can_pay_online && <p className="text-sm">Payment to {invoice.payment_recipient}</p>}
      <p className="font-semibold">{invoice.party_name}</p>
      <ul className="divide-y">{invoice.lines.map((line, index) => <li key={index} className="flex justify-between py-2"><span>{line.description_ml || line.description}</span><span>{rupees(line.amount)}</span></li>)}</ul>
      <p className="flex justify-between font-semibold"><span>ആകെ · Total</span><span>{rupees(invoice.total)}</span></p>
      <p className="flex justify-between"><span>അടച്ചത് · Paid</span><span>{rupees(invoice.paid)}</span></p>
      <p className="flex justify-between text-lg font-bold"><span>ബാക്കി · Balance</span><span>{rupees(invoice.balance)}</span></p>
      {invoice.payments.map(row => <p key={row.receipt_number} className="text-sm text-stone-600">✓ {row.receipt_number} · {rupees(row.amount)} · {row.mode}</p>)}
      {branding.footer && <p className="whitespace-pre-line text-sm text-stone-600">{branding.footer}</p>}
    </section>
    {invoice.can_pay_online && !invoice.link_expired ? <section className="mt-4 space-y-3">
      <label className="block"><span className="block font-semibold">അടയ്ക്കുന്ന തുക · Amount to pay</span>
        <input className="mt-1 w-full rounded-xl border border-stone-300 px-4 py-3 text-lg" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}/></label>
      <button onClick={pay} disabled={state.busy || Boolean(notice)} className="w-full rounded-xl bg-orange-700 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50">ഓൺലൈനായി അടയ്ക്കുക · Pay online</button>
      <details className="rounded-xl border border-stone-300 bg-white p-3 text-center">
        <summary className="cursor-pointer text-sm font-medium">പേയ്മെന്റ് QR · Show payment QR</summary>
        <div className="mt-2 flex justify-center">
          <QRCodeSVG value={new URL(`/pay/${encodeURIComponent(token)}`, window.location.origin).href} size={180} includeMargin title="Open this invoice on another device"/>
        </div>
        <p className="text-sm text-stone-700">Scan with another phone to open this invoice.</p>
      </details>
    </section> : null}
    {invoice.link_expired ? <p className="mt-4 rounded-lg bg-amber-50 p-3">This link has expired. Please ask the committee to resend it.</p> : null}
    {notice && <p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-950">{notice}</p>}
    {state.error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">{state.error}</p> : null}
    <div className="mt-6 grid gap-3 print:hidden">
      <a className="block rounded-xl border border-orange-700 bg-white px-4 py-3 text-center font-semibold text-orange-800" href={`/api/backend/committee/public/pay/${token}/pdf`}>PDF ഡൗൺലോഡ് · Download PDF</a>
      <div className="flex justify-center"><ListingReturnLink listing={invoice.committee} prominent/></div>
    </div>
  </main>
}
