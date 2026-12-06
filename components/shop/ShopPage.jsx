'use client'

// Plain multi-vendor shop: product list, cart, pickup/delivery, online payment, my orders.
import Link from 'next/link'
import BillingFields from '@/components/BillingFields'
import { loadRazorpay } from '@/lib/razorpay'
import { useEffect, useMemo, useState } from 'react'
import { clientApi, hasAuthSession } from '@/lib/client-api'
import { newKey, rupees } from '@/lib/committee-api'

const input = 'mt-1 w-full rounded-lg border border-stone-300 px-3 py-2'

export default function ShopPage() {
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState({})
  const [form, setForm] = useState({ fulfilment: 'pickup', contact_name: '', contact_phone: '', line1: '', pincode: '' })
  const [billing, setBilling] = useState({})
  const [quote, setQuote] = useState(null)
  const [orders, setOrders] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState('')

  const loadOrders = () => hasAuthSession() && clientApi('shop/me/orders').then(setOrders).catch(() => {})
  useEffect(() => {
    fetch('/api/backend/shop/products').then(r => r.json()).then(body => setProducts(body.data || [])).catch(() => setMessage('Shop is unavailable.'))
    loadOrders()
  }, [])
  const lines = useMemo(() => products.filter(p => cart[p.uuid]).map(p => ({ ...p, quantity: cart[p.uuid] })), [products, cart])
  const total = lines.reduce((sum, line) => sum + Number(line.price) * line.quantity, 0)
  const add = (product, step) => { setQuote(null); setKey(''); setCart(current => ({ ...current, [product.uuid]: Math.max(0, Math.min(product.available, (current[product.uuid] || 0) + step)) })) }

  const checkout = async (event) => {
    event.preventDefault()
    if (!hasAuthSession()) { window.location.assign('/login?next=/shop'); return }
    if (busy) return
    setBusy(true); setMessage('')
    try {
      const body = { lines: lines.map(line => ({ product_uuid: line.uuid, quantity: line.quantity })), fulfilment: form.fulfilment, contact_name: form.contact_name,
        contact_phone: form.contact_phone.startsWith('+') ? form.contact_phone : `+91${form.contact_phone}`, address: form.fulfilment === 'delivery' ? { line1: form.line1, pincode: form.pincode } : {}, billing }
      if (!quote) {
        setQuote(await clientApi('shop/orders/quote', { method: 'POST', body }))
        return
      }
      const idempotency = key || newKey()
      setKey(idempotency)
      const data = await clientApi('shop/orders', { method: 'POST', body: { ...body, quoted_total: quote.total }, headers: { 'Idempotency-Key': idempotency } })
      if (data.checkout?.mock) await clientApi(`shop/orders/${data.order.uuid}/mock-complete`, { method: 'POST', body: {} })
      else if (data.checkout?.checkout_url) { window.location.assign(data.checkout.checkout_url); return }
      else if (data.checkout?.provider === 'razorpay' && data.checkout.client_payload?.order_id) {
        await loadRazorpay()
        await new Promise((resolve, reject) => {
          const checkout = new window.Razorpay({ ...data.checkout.client_payload, name: 'TempleAddress', handler: resolve,
            modal: { ondismiss: () => reject(new Error('Payment window closed. You can retry from this cart.')) } })
          checkout.on('payment.failed', result => reject(new Error(result.error?.description || 'Payment failed.')))
          checkout.open()
        })
      } else if (data.checkout) throw new Error('The payment gateway did not return a checkout page.')
      setCart({}); setQuote(null); setKey(''); setMessage(`Order ${data.order.number} placed.`); loadOrders()
    } catch (error) {
      if (error.message?.includes('price changed')) { setQuote(null); setKey('') }
      setMessage(error.message || 'Could not place the order.')
    } finally { setBusy(false) }
  }

  return <main className="mx-auto max-w-5xl px-4 py-8">
    <h1 className="text-2xl font-bold">Shop</h1>
    {message ? <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3">{message}</p> : null}
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map(product => <article key={product.uuid} className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{product.name_en}</h2>
        {product.name_ml ? <p lang="ml" className="text-sm text-stone-600">{product.name_ml}</p> : null}
        <p className="text-xs text-stone-500">{product.vendor}</p>
        <p className="mt-2 font-bold">{rupees(product.price)}</p>
        <p className="text-xs text-stone-500">{product.available ? `${product.available} available` : 'Out of stock'}</p>
        <div className="mt-3 flex items-center gap-3">
          <button className="rounded border px-3" disabled={busy} onClick={() => add(product, -1)} aria-label={`Remove one ${product.name_en}`}>−</button>
          <span>{cart[product.uuid] || 0}</span>
          <button className="rounded border px-3" disabled={busy || !product.available} onClick={() => add(product, 1)} aria-label={`Add one ${product.name_en}`}>+</button>
        </div>
      </article>)}
    </div>
    {lines.length ? <form onSubmit={checkout} onChange={() => { setQuote(null); setKey('') }} aria-busy={busy} className="mt-8 max-w-md space-y-3 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">Cart · {rupees(total)}</h2>
      <fieldset disabled={busy} className="space-y-3">
      <label className="block">Pickup or delivery<select className={input} value={form.fulfilment} onChange={e => setForm({ ...form, fulfilment: e.target.value })}>
        <option value="pickup">Counter pickup</option><option value="delivery">Delivery (shipping added)</option></select></label>
      <label className="block">Name<input className={input} required value={form.contact_name} onChange={e => setForm({ ...form, contact_name: e.target.value })}/></label>
      <label className="block">Mobile<input className={input} required inputMode="tel" value={form.contact_phone} onChange={e => setForm({ ...form, contact_phone: e.target.value })}/></label>
      {form.fulfilment === 'delivery' ? <>
        <label className="block">Address<input className={input} required value={form.line1} onChange={e => setForm({ ...form, line1: e.target.value })}/></label>
        <label className="block">Pincode<input className={input} required inputMode="numeric" value={form.pincode} onChange={e => setForm({ ...form, pincode: e.target.value })}/></label>
      </> : null}
      <BillingFields value={billing} onChange={setBilling} showAddress={form.fulfilment === 'pickup'} stateLabel={form.fulfilment === 'delivery' ? 'Delivery state or union territory' : undefined}/>
      </fieldset>
      {quote && <dl className="space-y-2 rounded-lg bg-stone-50 p-3 text-sm" aria-live="polite">
        {['subtotal', 'shipping', 'tax_total', 'total'].map((key, index) => <div key={key} className="flex justify-between gap-2">
          <dt>{['Items', 'Shipping', 'GST', 'Total to pay'][index]}</dt><dd>{rupees(quote[key])}</dd>
        </div>)}
      </dl>}
      <button disabled={busy} className="w-full rounded-lg bg-orange-700 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Please wait…' : quote ? `Pay ${rupees(quote.total)}` : 'Review total'}</button>
    </form> : null}
    {orders.length ? <section className="mt-10"><h2 className="font-semibold">My orders</h2>
      <ul className="mt-2 divide-y rounded-xl border bg-white">{orders.map(order => <li key={order.uuid} className="p-3 text-sm">{order.number} · {order.status} · {rupees(order.total)} · {order.fulfilment}{order.invoice_number && <Link className="ml-3 text-saffron-700 underline" href={`/shop/orders/${order.uuid}/invoice`}>View GST invoice</Link>}</li>)}</ul>
    </section> : null}
  </main>
}
