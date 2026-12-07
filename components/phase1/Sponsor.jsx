'use client'

// Sponsorship and subscription checkout (BRD 2.1, 2.2): plans and packages come from the backend; GST and totals are
// computed by the server. Online payment uses TempleAddress Razorpay; bank transfer, cheque and UPI QR are confirmed by
// the accounts team.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { Check, Globe2, Landmark, PenLine, QrCode, Search, ShieldCheck, Upload, Zap } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Field, Input, PublicShell } from '@/components/ui'
import BillingFields from '@/components/BillingFields'
import ListingReturnLink from '@/components/ListingReturnLink'
import { clientApi, isVerifiedUser, publicCatalogueApi, readAuth, requireAuth } from '@/lib/client-api'
import { LANGUAGE_CHANGED, useContentLanguage } from '@/components/PublicText'
import { sponsorReturnPath } from '@/lib/partner'
import { sponsorItemKey, sponsorshipItems, sponsorshipPreview } from '@/lib/sponsorship'
import { SITE } from '@/lib/site'
import { loadRazorpay } from '@/lib/razorpay'

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const METHODS = { razorpay: 'Pay online (UPI, card, net banking)', bank_transfer: 'Bank transfer (NEFT / IMPS)', cheque: 'Cheque', upi_qr: 'UPI QR (offline confirmation)' }
const STATUS = { payment_pending: 'Payment pending', awaiting_offline_payment: 'Awaiting payment confirmation', paid: 'Paid · active' }
const Card = ({ children, className = '' }) => <section className={`rounded-2xl border border-brown-100 bg-white p-5 ${className}`}>{children}</section>

async function openSponsorPayment(order) {
  if (!order.payment_order?.provider_order_id) throw new Error('Online payment is temporarily unavailable. Retry payment from this order.')
  if (order.payment_order.mock) {
    return clientApi(`dev/payment-orders/${order.payment_order.uuid}/authorize`, { method: 'POST', body: {} })
  }
  await loadRazorpay()
  await new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({ key: order.payment_order.key_id, order_id: order.payment_order.provider_order_id,
      amount: Math.round(Number(order.total) * 100), currency: order.currency, name: 'TempleAddress', description: `TempleAddress order ${order.code}`,
      handler: resolve, modal: { ondismiss: () => reject(new Error('Payment window closed. You can retry from this order.')) } })
    checkout.on('payment.failed', response => reject(new Error(response.error?.description || 'Payment failed.')))
    checkout.open()
  })
}

const PAYMENT_TILES = [
  ['omniware', 'Omniware / Federal Bank', ShieldCheck], ['razorpay', 'Razorpay', Zap], ['stripe', 'Stripe', Globe2],
  ['upi_qr', 'UPI / QR', QrCode], ['bank_transfer', 'Bank Transfer', Landmark], ['cheque', 'Cheque', PenLine],
]
const PAY_LABEL = { razorpay: 'Pay full amount via Razorpay', upi_qr: 'Place order · pay by UPI QR', bank_transfer: 'Place order · pay by bank transfer', cheque: 'Place order · pay by cheque' }

// Plans and sponsor packages as one comparison list (BRD 2.1): annual packages first, one-time purchases last.
function PackageCard({ row, active, disabled, featured, onChoose }) {
  return <button type="button" onClick={onChoose} disabled={disabled} aria-pressed={active}
    className={`relative flex h-full flex-col rounded-2xl border bg-white p-5 text-left transition ${active ? 'border-saffron-500 ring-2 ring-saffron-500/30' : featured ? 'border-saffron-400' : 'border-brown-100 hover:border-brown-300'} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
    {featured && <span className="pill mb-2 w-fit bg-saffron-50 text-saffron-700">Most chosen</span>}
    <h3 className="text-lg font-semibold leading-snug">{row.name}</h3>
    <p className="mt-1"><b className="font-display text-2xl text-brown-900">{money(row.price)}</b><small className="text-saffron-700">{row.unit}</small></p>
    <ul className="mt-3 space-y-1.5 text-sm text-brown-600">{row.benefits.map(text => <li key={text} className="flex gap-1.5"><Check size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true"/>{text}</li>)}</ul>
    {disabled && <small className="mt-auto pt-3 text-xs text-brown-500">{row.unavailable_reason || 'For your own listing'}</small>}
    {active && <span className="absolute right-3 top-3 rounded-full bg-saffron-500 p-1 text-white"><Check size={13} aria-hidden="true"/></span>}
  </button>
}

export function SponsorCheckout() {
  const router = useRouter(), params = useSearchParams()
  const language = useContentLanguage()
  const [catalogue, setCatalogue] = useState(null), [kind, setKind] = useState('self'), [listing, setListing] = useState(null)
  const [query, setQuery] = useState(''), [results, setResults] = useState([]), [choice, setChoice] = useState('')
  const [referral, setReferral] = useState(''), [referralState, setReferralState] = useState(null), [sponsor, setSponsor] = useState({ name: '', gstin: '', message: '' })
  const [billing, setBilling] = useState({})
  const [method, setMethod] = useState('razorpay'), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const submitting = useRef(false), checkoutKey = useRef(null), referralRequest = useRef(0)
  useEffect(() => {
    let active = true
    publicCatalogueApi('plans').then(rows => { if (active) setCatalogue(rows) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [language])
  const queryString = params.toString()
  useEffect(() => {
    const query = new URLSearchParams(queryString), uuid = query.get('listing'), slug = query.get('slug')
    if (uuid && readAuth()?.access) clientApi('me/managed-listings').then(rows => { const row = rows.find(item => item.uuid === uuid); if (row) setListing(row) }).catch(() => null)
    if (slug) publicCatalogueApi(`listings/${slug}`).then(setListing).catch(() => null)
    if (query.get('kind') === 'third_party') setKind('third_party')
    if (query.get('product')) setChoice(query.get('product'))
    if (query.get('method') && METHODS[query.get('method')]) setMethod(query.get('method'))
    try { const draft = JSON.parse(sessionStorage.getItem('ta-sponsor-details') || 'null'); if (draft) { setSponsor(draft.sponsor || draft); setBilling(draft.billing || {}) } } catch {}
    // Partner share links carry ?ref=<partner code>; prefill it so the sale is credited to that partner.
    if (query.get('ref')) { setReferral(query.get('ref').toUpperCase()); clientApi(`referrals/${encodeURIComponent(query.get('ref'))}`, { auth: false }).then(setReferralState).catch(() => setReferralState({ valid: false })) }
  }, [queryString])
  useEffect(() => {
    if (query.trim().length < 2) { setResults([]); return }
    let active = true
    const timer = window.setTimeout(() => publicCatalogueApi(`listings?search=${encodeURIComponent(query.trim())}&page_size=18`).then(data => { if (active) setResults((data.results || data).filter(row => ['temple', 'festival'].includes(row.listing_type)).slice(0, 6)) }).catch(() => { if (active) setResults([]) }), 300)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query, language])
  const selectedSlug = listing?.slug
  useEffect(() => {
    if (!selectedSlug) return
    let version = 0
    const updateLanguage = () => {
      const request = ++version
      publicCatalogueApi(`listings/${selectedSlug}`).then(row => {
        if (request === version) setListing(current => current?.slug === row.slug ? row : current)
      }).catch(() => null)
    }
    window.addEventListener(LANGUAGE_CHANGED, updateLanguage)
    return () => {
      version += 1
      window.removeEventListener(LANGUAGE_CHANGED, updateLanguage)
    }
  }, [selectedSlug])
  const items = sponsorshipItems(catalogue)
  const allowed = row => row.available !== false && (kind === 'self' || row.kind === 'package')
  // One "Most chosen" badge: the admin's featured item, else the Patron tier.
  const featuredItem = items.find(row => row.featured) || items.find(row => row.tier === 'patron')
  // Patron is preselected, as in the approved prototype, once the catalogue arrives.
  const selected = items.find(row => sponsorItemKey(row) === choice && allowed(row)) || (!choice && featuredItem && allowed(featuredItem) ? featuredItem : null)
  const { subtotal, tax: gst, total } = sponsorshipPreview(selected?.price, catalogue?.gst_percent)
  const methods = catalogue?.payment_methods || ['razorpay'], open = Boolean(catalogue?.commerce_enabled)
  const paymentLabel = catalogue?.mock_payments && method === 'razorpay' ? 'Complete test payment' : PAY_LABEL[method] || 'Continue'
  async function checkReferral() { const id = ++referralRequest.current; if (!referral.trim()) return setReferralState(null); try { const state = await clientApi(`referrals/${encodeURIComponent(referral.trim())}`, { auth: false }); if (id === referralRequest.current) setReferralState(state) } catch { if (id === referralRequest.current) setReferralState({ valid: false }) } }
  async function pay(event) {
    event.preventDefault(); setError('')
    if (submitting.current) return
    if (!open) return setError(`Online checkout opens soon. For plan or advertising orders, write to ${SITE.email} or WhatsApp ${SITE.whatsappDisplay}.`)
    try { sessionStorage.setItem('ta-sponsor-details', JSON.stringify({ sponsor, billing })) } catch {}
    if (!requireAuth(router, sponsorReturnPath(queryString, listing, referral, kind, { product: selected ? sponsorItemKey(selected) : '', method }))) return
    if (!isVerifiedUser(readAuth()?.user)) return setError('Sign in with mobile OTP or Google to continue.')
    if (!listing) return setError('Choose a temple or festival listing.')
    if (!selected) return setError(kind === 'self' ? 'Choose a plan.' : 'Choose an advertising package.')
    if (kind === 'third_party' && !sponsor.name.trim()) return setError('Enter the advertiser name.')
    setBusy(true); submitting.current = true
    try {
      const body = { listing_uuid: listing.uuid, kind, plan_code: selected.kind === 'plan' ? selected.code : '', package_code: selected.kind === 'package' ? selected.code : '', referral_code: referral.trim(), payment_method: method, sponsor: kind === 'third_party' ? sponsor : {}, billing }
      const fingerprint = JSON.stringify(body)
      if (checkoutKey.current?.fingerprint !== fingerprint) checkoutKey.current = { fingerprint, key: crypto.randomUUID() }
      const order = await clientApi('me/sale-orders', { method: 'POST', headers: { 'Idempotency-Key': checkoutKey.current.key }, body })
      try { sessionStorage.removeItem('ta-sponsor-details') } catch {}
      if (method === 'razorpay' && order.status === 'payment_pending') {
        await openSponsorPayment(order).catch(() => null)
        await clientApi(`me/sale-orders/${order.code}/payment-check`, { method: 'POST', body: {} }).catch(() => null)
      }
      router.push(`/sponsor/orders/${order.code}`)
    } catch (err) { setError(err.message) } finally { setBusy(false); submitting.current = false }
  }
  return <PublicShell><main className="mx-auto max-w-6xl px-4 py-10">
    <form onSubmit={pay} className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="min-w-0">
        <h1 className="font-display text-3xl font-semibold md:text-4xl">TempleAddress Plans & Advertising</h1>
        <p className="mt-3 max-w-2xl text-brown-600">Buy a TempleAddress plan for your listing, or fund a plan for a temple or festival with an advertising package. Approved ads appear on the listing according to the package.</p>
        {!catalogue && !error && <p role="status" className="mt-8 text-sm text-brown-500">Loading packages…</p>}
        {catalogue && !items.length && <p className="mt-8 rounded-2xl border border-brown-100 bg-white p-5 text-sm text-brown-600">Plans and advertising packages are being finalised. Write to <a className="text-saffron-700 underline" href={`mailto:${SITE.email}`}>{SITE.email}</a> for plan and advertising orders.</p>}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{items.map(row => <PackageCard key={sponsorItemKey(row)} row={row} active={selected && sponsorItemKey(selected) === sponsorItemKey(row)} disabled={!allowed(row)} featured={row === featuredItem} onChoose={() => setChoice(sponsorItemKey(row))}/>)}</div>
        {items.length > 0 && <p className="mt-4 text-xs text-brown-500">Prices exclude GST at {catalogue?.gst_percent ?? 18}%. TempleAddress issues a GST tax invoice for these purchases.</p>}
        {kind === 'third_party' && <Card className="mt-6"><h2 className="mb-3 text-lg font-semibold">Advertiser details</h2><div className="grid gap-3 sm:grid-cols-2">
          <Field label="Advertiser or organisation name"><Input value={sponsor.name} onChange={e => setSponsor(s => ({ ...s, name: e.target.value }))} maxLength={160}/></Field>
          <Field label="GSTIN (if registered)"><Input value={sponsor.gstin} onChange={e => setSponsor(s => ({ ...s, gstin: e.target.value.toUpperCase() }))} maxLength={15}/></Field>
          <div className="sm:col-span-2"><Field label="Advertising message (optional)"><Input value={sponsor.message} onChange={e => setSponsor(s => ({ ...s, message: e.target.value }))} maxLength={200}/></Field></div>
        </div><p className="mt-3 flex items-center gap-1.5 text-xs text-brown-500"><Upload size={13} aria-hidden="true"/>You can upload the logo and advertisement banner after payment.</p></Card>}
      </section>
      <aside className="h-fit min-w-0 rounded-2xl border border-brown-100 bg-white p-5 shadow-soft lg:sticky lg:top-24">
        <h2 className="font-display text-xl font-semibold">Plan checkout</h2>
        <p className="mt-4 text-sm font-semibold">Purchase type</p>
        <div className="mt-2 grid grid-cols-2 gap-2">{[['self', 'Buy a Plan for Your Listing', 'Your committee pays for its TempleAddress plan'], ['third_party', 'Fund a Plan with Advertising', 'Buy a plan for a listing with advertising options']].map(([value, title, text]) =>
          <label key={value} className={`cursor-pointer rounded-xl border p-3 text-sm ${kind === value ? 'border-saffron-500 bg-saffron-50' : 'border-brown-100'}`}><span className="flex items-center gap-2"><input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} className="accent-saffron-600"/><b>{title}</b></span><small className="mt-1 block text-xs text-brown-500">{text}</small></label>)}</div>
        <p className="mt-5 text-sm font-semibold">Partner code (optional)</p>
        <div className="mt-2 flex gap-2"><Input value={referral} onChange={e => { referralRequest.current++; setReferral(e.target.value.toUpperCase()); setReferralState(null) }} placeholder="e.g. P00124" aria-label="Partner code"/><button type="button" className="btn-g shrink-0" onClick={checkReferral}>Validate</button></div>
        <p className={`mt-1 text-xs ${referralState?.valid ? 'text-emerald-700' : referralState ? 'text-red-700' : 'text-saffron-700'}`}>{referralState?.valid ? `Valid partner code · ${referralState.name || referralState.code}` : referralState ? 'This partner code is not valid.' : 'Referred by a TempleAddress partner? Validate their code to credit the sale.'}</p>
        <p className="mt-5 text-sm font-semibold">Select a temple or festival listing</p>
        {!listing && <div className="relative mt-2"><Search size={16} className="absolute left-3 top-3 text-brown-400" aria-hidden="true"/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, place or code…" className="input pl-9" aria-label="Search temple or festival listings"/>
          {results.length > 0 && <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-brown-100 bg-white shadow-soft">{results.map(row => <li key={row.uuid}><button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-brown-50" onClick={() => { setListing(row); setQuery(''); setResults([]) }}><b>{row.name_en}</b><small className="block text-brown-500">{row.code} · {row.district?.name_en || row.address}</small></button></li>)}</ul>}</div>}
        {listing && <div className="mt-2 flex items-center gap-3 rounded-xl border border-brown-100 p-2.5">
          {listing.cover ? <img src={listing.cover} alt="" className="h-11 w-11 rounded-lg object-cover"/> : <span className="photo h-11 w-11 shrink-0 rounded-lg"/>}
          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{listing.name_en}</b><small className="block truncate text-xs text-brown-500">{listing.code} · {listing.district?.name_en || listing.address || ''}</small></span>
          <select className="input !w-auto !py-1.5 text-sm" aria-label="Plan for this listing" value={selected ? sponsorItemKey(selected) : ''} onChange={e => setChoice(e.target.value)}><option value="" disabled>Choose a plan</option>{items.filter(allowed).map(row => <option key={sponsorItemKey(row)} value={sponsorItemKey(row)}>{row.name}</option>)}</select>
          <button type="button" className="text-xs text-brown-500 underline" onClick={() => setListing(null)}>Change</button>
        </div>}
        <div className="mt-5"><BillingFields value={billing} onChange={setBilling} showName={kind === 'self'} showGstin={kind === 'self'}/></div>
        <p className="mt-5 text-sm font-semibold">Payment method</p>
        <div className="mt-2 grid grid-cols-3 gap-2">{PAYMENT_TILES.map(([value, label, Icon]) => { const enabled = methods.includes(value); return <button key={value} type="button" disabled={!enabled} onClick={() => setMethod(value)} aria-pressed={method === value}
          className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-3 text-center text-xs font-medium ${method === value ? 'border-saffron-500 bg-saffron-50 text-saffron-800' : 'border-brown-100'} ${enabled ? 'hover:border-brown-300' : 'cursor-not-allowed opacity-50'}`}><Icon size={17} aria-hidden="true"/>{label}{!enabled && <small className="text-[10px] text-brown-400">Coming soon</small>}</button> })}</div>
        <dl className="mt-5 space-y-2 rounded-xl bg-brown-50 p-4 text-sm">
          <div className="flex justify-between"><dt>Selected plan{listing ? ' (1 listing)' : ''}{selected ? ` · ${selected.name}` : ''}</dt><dd>{money(subtotal)}</dd></div>
          <div className="flex justify-between border-t border-brown-100 pt-2"><dt>GST {catalogue?.gst_percent ?? 18}%</dt><dd>{money(gst)}</dd></div>
          <div className="flex justify-between border-t border-brown-100 pt-2 text-base font-bold"><dt>Total</dt><dd>{money(total)}</dd></div>
        </dl>
        <p className="mt-3 text-sm font-semibold">Payment to VASS SYSTEMS LLP (TempleAddress)</p>
        <p className="mt-1 text-xs text-brown-600">A GST invoice is issued after payment confirmation.</p>
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button className="btn-p mt-4 w-full !py-3" disabled={busy || !items.length || !open}>{busy ? 'Please wait…' : open ? paymentLabel : 'Checkout opens soon'}</button>
        {open && <p className="mt-2 text-xs text-saffron-700">{catalogue.mock_payments ? 'Local test checkout. No money will be collected.' : method === 'razorpay' ? 'Gateway-confirmed payments activate immediately and issue a final GST tax invoice.' : 'Offline payments are confirmed by our accounts team before the plan activates.'}</p>}
        {!open && catalogue && <p className="mt-2 text-xs text-brown-500">Checkout is currently closed. For plans and advertising, write to <a className="underline" href={`mailto:${SITE.email}`}>{SITE.email}</a> or WhatsApp {SITE.whatsappDisplay}.</p>}
        <Link href="/sponsor/orders" className="mt-4 block text-center text-sm font-semibold text-saffron-700">My Plan & Ad Orders →</Link>
      </aside>
    </form>
  </main></PublicShell>
}

export function SponsorOrders() {
  const router = useRouter(), [rows, setRows] = useState(null), [error, setError] = useState('')
  useEffect(() => { if (!requireAuth(router, '/sponsor/orders')) return; clientApi('me/sale-orders').then(setRows).catch(err => setError(err.message)) }, [router])
  return <PublicShell><main className="mx-auto max-w-3xl px-4 py-10"><div className="flex items-center justify-between"><h1 className="font-display text-3xl font-semibold">My Plan & Ad Orders</h1><Link className="btn-p" href="/sponsor">New plan or ad order</Link></div>{error && <p role="alert" className="mt-4 text-red-700">{error}</p>}<div className="mt-6 space-y-3">{rows?.map(row => <Link key={row.code} href={`/sponsor/orders/${row.code}`} className="block rounded-2xl border border-brown-100 bg-white p-4 hover:border-saffron-400"><div className="flex justify-between"><b>{row.listing?.name_en}</b><span className="text-sm">{STATUS[row.status] || row.status}</span></div><p className="text-sm text-brown-500">{row.code} · {row.lines.map(line => line.description).join(', ')} · {money(row.total)}</p></Link>)}{rows && !rows.length && <p className="text-brown-500">No plan or ad orders yet.</p>}{!rows && !error && <p role="status">Loading…</p>}</div></main></PublicShell>
}

export function SponsorOrder() {
  const { code } = useParams(), router = useRouter(), [order, setOrder] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('')
  const load = () => clientApi(`me/sale-orders/${code}`).then(setOrder).catch(err => setError(err.message))
  useEffect(() => { if (!requireAuth(router, `/sponsor/orders/${code}`)) return; load() }, [router, code]) // eslint-disable-line react-hooks/exhaustive-deps
  async function check() { setBusy(true); try { setOrder(await clientApi(`me/sale-orders/${code}/payment-check`, { method: 'POST', body: {} })) } catch (err) { setError(err.message) } finally { setBusy(false) } }
  async function retry() { setBusy(true); setError(''); try {
    const current = await clientApi(`me/sale-orders/${code}/payment-order`, { method: 'POST', body: {} }); setOrder(current)
    if (current.status === 'payment_pending') await openSponsorPayment(current)
    await check()
  } catch (err) { setError(err.message) } finally { setBusy(false) } }
  async function upload(event) { event.preventDefault(); setBusy(true); setError(''); try { const form = new FormData(event.currentTarget); await clientApi(`me/sale-orders/${code}/advertisement`, { method: 'POST', body: form }); setNotice('Banner submitted for review.'); await load() } catch (err) { setError(err.message) } finally { setBusy(false) } }
  if (!order) return <PublicShell><main className="mx-auto max-w-3xl px-4 py-10">{error ? <p role="alert" className="text-red-700">{error}</p> : <p role="status">Loading order…</p>}</main></PublicShell>
  const ad = order.advertisements?.[0]
  const upi = order.payment_method === 'upi_qr' && order.payment_instructions?.upi_id ? `upi://pay?${new URLSearchParams({ pa: order.payment_instructions.upi_id, pn: 'TempleAddress', am: order.total, cu: order.currency, tr: order.code, tn: order.code })}` : ''
  return <PublicShell><main className="mx-auto max-w-3xl space-y-5 px-4 py-10"><div><Link className="text-sm text-saffron-700" href="/sponsor/orders">← My Plan & Ad Orders</Link><h1 className="mt-2 font-display text-3xl font-semibold">{order.listing?.name_en}</h1><p className="text-brown-500">{order.code} · {STATUS[order.status] || order.status}</p></div>
    {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}{error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {order.status === 'paid' && <ListingReturnLink listing={order.listing}/>}
    <Card><ul className="space-y-2 text-sm">{order.lines.map(line => <li key={line.code} className="flex justify-between"><span>{line.description}</span><b>{money(line.amount)}</b></li>)}</ul><div className="mt-3 space-y-1 border-t pt-3 text-sm"><div className="flex justify-between"><span>GST</span><span>{money(order.tax_total)}</span></div><div className="flex justify-between font-semibold"><span>Total</span><span>{money(order.total)}</span></div></div></Card>
    {order.referral_code && <p className="text-sm text-brown-500">Partner code: {order.referral_code}</p>}
    {order.subscriptions?.map(row => <Card key={row.starts_at}><h2 className="font-semibold">{row.plan}</h2><p className="text-sm">{new Date(row.starts_at).toLocaleDateString('en-IN')} – {new Date(row.ends_at).toLocaleDateString('en-IN')}</p></Card>)}
    {order.status === 'payment_pending' && <Card><p className="text-sm">{order.payment_order?.mock ? 'The local test payment is pending.' : 'We have not received confirmation from Razorpay yet.'}</p><div className="mt-3 flex flex-wrap gap-2"><button className="btn-p" disabled={busy} onClick={retry}>{order.payment_order?.mock ? 'Retry test payment' : 'Retry payment'}</button><button className="btn-g" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check payment status'}</button></div></Card>}
    {order.status === 'awaiting_offline_payment' && <Card><h2 className="font-semibold">{order.payment_instructions?.mock ? 'Test offline payment' : 'Complete your payment'}</h2>{order.payment_instructions?.mock
      ? <p className="mt-2 text-sm">{METHODS[order.payment_method]} · {money(order.total)} · Order <b>{order.code}</b></p>
      : <p className="mt-2 text-sm">Pay {money(order.total)} by {METHODS[order.payment_method] || order.payment_method} and quote <b>{order.code}</b> as the reference. Our accounts team activates the order once the money is received and the invoice then appears on this page.</p>}
      {order.payment_instructions?.text && <p className="mt-3 whitespace-pre-line rounded-xl bg-brown-50 p-3 text-sm">{order.payment_instructions.text}</p>}{upi && <div className="mt-4 space-y-2"><QRCodeSVG value={upi} size={180} marginSize={4}/><a href={upi} className="btn-g">Pay with a UPI app</a><p className="break-all text-xs">UPI ID: {order.payment_instructions.upi_id}</p></div>}{!order.payment_instructions?.text && !upi && <p className="mt-2 text-sm text-brown-500">For payment details, contact TempleAddress support at <a className="underline" href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p>}</Card>}
    {order.invoice && <Card><h2 className="font-semibold">Invoice {order.invoice.number}</h2><p className="text-sm text-brown-500">Issued {new Date(order.invoice.issued_at).toLocaleDateString('en-IN')} · payment reference {order.invoice.snapshot.payment_reference}</p><Link className="btn-g mt-3" href={`/sponsor/orders/${order.code}/invoice`}>View invoice</Link></Card>}
    {ad && <Card><h2 className="font-semibold">Sponsor banner</h2><p className="mt-1 text-sm text-brown-500">Status: {ad.status.replaceAll('_', ' ')}{ad.media_url ? '' : ' · no banner uploaded yet'}</p>{ad.media_url && ad.status !== 'awaiting_creative' && <p className="mt-1 text-xs text-brown-500">Shown on the temple page once approved.</p>}{ad.review_note && <p className="mt-2 text-sm">Review feedback: {ad.review_note}</p>}{ad.status === 'active' && ad.placements?.includes('qr_board') && <Link className="btn-g mt-3" href={`/sponsor/orders/${order.code}/qr`}>Open QR board</Link>}{ad.status === 'active' && ad.placements?.includes('sponsor_page') && <Link className="btn-g ml-2 mt-3" href={`/sponsors/${ad.uuid}`}>Sponsor page</Link>}{ad.status === 'awaiting_creative' && <form onSubmit={upload} className="mt-3 space-y-3"><Field label="Banner or logo (JPG, PNG or WebP, up to 5 MB)"><input name="media" type="file" accept="image/jpeg,image/png,image/webp" required className="input"/></Field><Field label="Link (optional)"><Input name="click_url" type="url" placeholder="https://"/></Field><button className="btn-p" disabled={busy}><Upload size={15}/>{busy ? 'Uploading…' : 'Submit for approval'}</button></form>}</Card>}
  </main></PublicShell>
}
