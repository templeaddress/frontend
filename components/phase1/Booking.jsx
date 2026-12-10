'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { Field, Input, PublicShell } from '@/components/ui'
import ListingReturnLink from '@/components/ListingReturnLink'
import ReceiptIdentity from '@/components/ReceiptIdentity'
import { CalendarDays, Clock3, CreditCard, Phone, Download, Plus, Printer, Share2 } from 'lucide-react'
import { API_ORIGIN } from '@/lib/api'
import PublicText, { LANGUAGE_CHANGED } from '@/components/PublicText'
import { clientApi, isVerifiedUser, publicCatalogueApi, readAuth, requireAuth, saveAuth } from '@/lib/client-api'
import { apiCollection } from '@/lib/catalogue'
import StarSelect from './StarSelect'
import { displayDate, displayTime, earliestDate, indiaDate, recurringDates } from '@/lib/booking-dates'
import OtpInput from './OtpInput'
import styles from './Template.module.css'

const Wrap = ({ children }) => <main className="mx-auto max-w-2xl px-4 py-10">{children}</main>

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout]')
    if (existing) { existing.addEventListener('load', resolve, { once: true }); existing.addEventListener('error', reject, { once: true }); return }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.dataset.razorpayCheckout = 'true'; script.onload = resolve
    script.onerror = () => reject(new Error('Razorpay Checkout could not be loaded.'))
    document.head.appendChild(script)
  })
}

async function openPayment({ booking, config, user, mode }) {
  if (!booking.payment_order?.uuid) throw new Error('Razorpay order was not created.')
  const remainingSeconds = Math.floor((new Date(booking.payment_deadline_at).getTime() - Date.now()) / 1000)
  if (remainingSeconds <= 0) throw new Error('This booking hold has expired. Create a new booking.')
  if (config?.payment_mode === 'mock') {
    return clientApi(`dev/payment-orders/${booking.payment_order.uuid}/authorize`, { method: 'POST', body: { method: 'upi' } })
  }
  if (!(booking.payment_order.key_id || config?.razorpay_key_id) || !booking.payment_order.provider_order_id) throw new Error('Razorpay is not configured.')
  await loadRazorpay()
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: booking.payment_order.key_id || config.razorpay_key_id,
      order_id: booking.payment_order.provider_order_id,
      amount: Math.round(Number(booking.amount_total) * 100),
      currency: booking.currency,
      timeout: remainingSeconds,
      name: 'TempleAddress',
      description: `${mode === 'donation' ? 'Donation' : 'Pooja booking'} ${booking.code}`,
      prefill: { name: user?.name || booking.contact_name, email: user?.email || booking.contact_email, contact: user?.mobile_e164 || booking.contact_mobile },
      notes: { booking_code: booking.code },
      theme: { color: '#c85b20' },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment window was closed. Your booking remains payable until its hold expires.')) },
    })
    checkout.on('payment.failed', response => reject(new Error(response.error?.description || 'Payment failed. You may retry while the hold is valid.')))
    checkout.open()
  })
}

const STEPS = { booking: ['Pooja', 'Contact', 'Verify', 'Summary'], donation: ['Donation', 'Contact', 'Verify', 'Summary'] }
const deliveryLabel = snapshot => !snapshot?.method ? '—' : snapshot.method === 'collection' ? 'Counter collection' : snapshot.method === 'home_delivery' ? `Home delivery · ${snapshot.status || 'pending'}${snapshot.tracking_number ? ` · ${snapshot.courier} ${snapshot.tracking_number}` : ''}` : 'Not needed'
const FREQUENCIES = [['weekly', 'Every week'], ['monthly', 'Every month'], ['daily', 'Every day']]

// Prasadam choices a pooja offers (prasadam_details): counter collection and, where enabled, paid home delivery.
function prasadamChoices(option) {
  const details = option.prasadam_details || {}, home = details.home_delivery || {}
  return [...(details.collection === false ? [] : [['collection', 'Collect at temple counter']]),
    ...(home.enabled ? [['home_delivery', `Send by post / courier · ${money(home.charge || 0)} per unit${home.timeframe ? ` · ${home.timeframe}` : ''}`]] : []),
    ['not_applicable', 'Not needed']]
}

// List filters drawn from what the catalogue carries: live (today only), special (fixed-date) and regular poojas.
const POOJA_GROUPS = [['all', 'All poojas'], ['daily', 'Daily poojas'], ['live', 'Live today'], ['special', 'Special poojas']]
const poojaGroup = option => option.item_type === 'special_pooja' ? 'special' : option.is_live ? 'live' : 'daily'

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const localMobile = value => String(value || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')

const checkoutFieldNames = {
  contact_name: 'name', recipient_name: 'name', name: 'name',
  contact_mobile: 'mobile', mobile: 'mobile',
  contact_email: 'email', email: 'email',
  address: 'address', pincode: 'pincode', alternate_mobile: 'alternate_mobile',
}

function checkoutMessages(fields) {
  return Object.entries(fields || {}).flatMap(([key, value]) => {
    if (typeof value === 'string') {
      const field = key === 'prasadam' && /pin\s?code/i.test(value) ? 'pincode' : checkoutFieldNames[key]
      return [{ field, message: value }]
    }
    if (Array.isArray(value)) {
      return value.flatMap(entry => typeof entry === 'string'
        ? checkoutMessages({ [key]: entry })
        : checkoutMessages(entry))
    }
    return value && typeof value === 'object' ? checkoutMessages(value) : []
  })
}

function bookingErrorMessage(error) {
  return checkoutMessages(error.fields).map(({ message }) => message).join(' ') || error.message
}

function rejectsDeliveryPin(option, pincode) {
  const allowed = option?.prasadam_details?.home_delivery?.pincodes
  return Array.isArray(allowed) && allowed.length > 0 && !allowed.some(code => String(code) === pincode)
}

function Stepper({ labels, step, original = false }) {
  if (original) return <ol className={styles.stepper} aria-label="Booking steps">{labels.map((label, index) => <li key={label} className={styles.step} aria-current={index + 1 === step ? 'step' : undefined} aria-label={`${index + 1}. ${label}`}>
    <span className={`${styles.stepDot} ${index + 1 <= step ? styles.stepActive : ''}`} title={label}>{index + 1}</span>
    {index < labels.length - 1 && <span className={`${styles.stepLine} ${index + 1 < step ? styles.stepDone : ''}`}/>}
  </li>)}</ol>
  return <ol className="mt-5 flex items-center gap-2" aria-label="Booking steps">{labels.map((label, index) => <li key={label} className="flex flex-1 items-center gap-2">
    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${index + 1 <= step ? 'bg-saffron-600 text-white' : 'bg-brown-100 text-brown-500'}`} aria-current={index + 1 === step ? 'step' : undefined}>{index + 1 < step ? '✓' : index + 1}</span>
    <span className={`hidden text-sm sm:inline ${index + 1 === step ? 'font-semibold' : 'text-brown-500'}`}>{label}</span>
    {index < labels.length - 1 && <span className={`h-px flex-1 ${index + 1 < step ? 'bg-saffron-600' : 'bg-brown-200'}`}/>}
  </li>)}</ol>
}

function RemainingSlots({ path }) {
  const [availability, setAvailability] = useState()
  useEffect(() => {
    let current = true
    clientApi(path, { auth: false }).then(data => {
      if (current) setAvailability(data)
    }).catch(() => {
      if (current) setAvailability(null)
    })
    return () => { current = false }
  }, [path])

  let message = <PublicText>Could not check available slots.</PublicText>
  if (availability === undefined) message = <PublicText>Checking available slots…</PublicText>
  else if (availability?.remaining_slots > 0) message = <PublicText values={{ count: availability.remaining_slots }}>{'Slots remaining: {count}'}</PublicText>
  else if (availability?.code === 'CAPACITY_FULL') message = <PublicText>No slots remaining for this date.</PublicText>
  else if (availability?.remaining_slots === 0) message = <PublicText>Booking is unavailable for this date.</PublicText>

  return <span role="status">{message}</span>
}

// One devotee line for a pooja or special pooja; prefilled from the signed-in profile or a saved family member.
function AddForm({ listingSlug, option, me, family, stars, guestMobile = '', onAdd, onCancel, busy, error }) {
  const self = { name: me?.name || '', star: me?.default_ritual_details?.star_value || '' }
  const [who, setWho] = useState(me ? 'me' : 'other')
  const [devotee, setDevotee] = useState(self.name)
  const [star, setStar] = useState(self.star)
  const [date, setDate] = useState(option.item_type === 'special_pooja' ? option.occurrence.date : earliestDate(option))
  const [quantity, setQuantity] = useState(1)
  // Guests give their mobile here too; it fills the Devotee Information step, where it stays editable and is verified by OTP.
  const [mobile, setMobile] = useState(me ? '' : localMobile(guestMobile))
  const earliest = option.item_type === 'special_pooja' ? '' : earliestDate(option)
  const availabilityPath = date && ['pooja', 'special_pooja'].includes(option.item_type)
    ? `listings/${encodeURIComponent(listingSlug)}/availability?${new URLSearchParams({ item: option.uuid, date, item_type: option.item_type })}`
    : null
  const quantityHint = availabilityPath && <RemainingSlots key={availabilityPath} path={availabilityPath}/>
  const choices = prasadamChoices(option)
  const [prasadam, setPrasadam] = useState(choices[0][0])
  const [repeat, setRepeat] = useState(false), [frequency, setFrequency] = useState('weekly'), [count, setCount] = useState(4)
  const canRepeat = option.item_type === 'pooja' && !option.is_live
  const dates = repeat && date ? recurringDates(date, frequency, Number(count) || 2) : []
  const charge = prasadam === 'home_delivery' ? Number(option.prasadam_details?.home_delivery?.charge || 0) : 0
  const lineTotal = (Number(option.price) + charge) * Number(quantity || 0) * (repeat ? dates.length : 1)
  function choose(value) {
    setWho(value)
    const member = family.find(row => row.uuid === value)
    if (value === 'me') { setDevotee(self.name); setStar(self.star) } else if (member) { setDevotee(member.name); setStar(member.star_value || '') } else { setDevotee(''); setStar('') }
  }
  const chip = (value, label) => <button type="button" key={value} onClick={() => choose(value)} aria-pressed={who === value} className={`rounded-full border px-3 py-1 text-sm ${who === value ? 'border-saffron-600 bg-saffron-50 font-semibold text-saffron-700' : 'border-brown-200'}`}>{label}</button>
  return <form onSubmit={event => { event.preventDefault(); if (!me && mobile.length !== 10) return
    onAdd({ who, devotee_name: devotee.trim(), contact_mobile: me ? '' : mobile, star_value: star, service_date: date, quantity: Number(quantity), prasadam: { method: prasadam }, recurrence: repeat ? { frequency, count: Number(count) } : null, dates }) }} className="mt-4 space-y-4 border-t pt-4">
    <div><p className="text-sm font-semibold"><PublicText>Who is this pooja for?</PublicText></p><div className="mt-2 flex flex-wrap gap-2">{chip('me', `Me${self.name ? ` (${self.name})` : ''}`)}{family.map(row => chip(row.uuid, row.name))}{chip('other', 'Someone else')}</div></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={<PublicText>Devotee name</PublicText>}><Input value={devotee} onChange={event => setDevotee(event.target.value)} maxLength={160} required placeholder="Name for the sankalpam"/></Field>
      <Field label="Nakshatra (star)"><StarSelect stars={stars} value={star} onChange={event => setStar(event.target.value)}/></Field>
      {!me && <Field label={<PublicText>Your mobile number</PublicText>} hint="For the receipt and booking updates. We verify it with an OTP before payment." className="sm:col-span-2"><div className="flex"><span className="input w-16 shrink-0 rounded-r-none bg-brown-50 text-center">+91</span><Input value={mobile} onChange={event => setMobile(event.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="tel" autoComplete="tel-national" pattern="[0-9]{10}" title="Enter a 10-digit mobile number" required placeholder="98765 43210" aria-label="Your mobile number"/></div></Field>}
      {option.item_type === 'special_pooja'
        ? <div className={`${styles.dateField} sm:col-span-2`}><p className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={17} className="text-saffron-600"/><PublicText>Pooja date</PublicText></p><p className={styles.dateChosen}>{displayDate(option.occurrence.date, true)} · {displayTime(option.occurrence.start_time)}{option.occurrence.end_time ? ` – ${displayTime(option.occurrence.end_time)}` : ''}</p><p className="mt-1 text-xs text-brown-500"><PublicText>This special pooja is held on a fixed date.</PublicText></p></div>
        : <div className={`${styles.dateField} sm:col-span-2`}><label htmlFor={`pooja-date-${option.uuid}`} className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={17} className="text-saffron-600"/><PublicText>Choose your pooja date</PublicText></label>
          <Input id={`pooja-date-${option.uuid}`} className="input mt-2" type="date" min={earliest} max={option.is_live ? indiaDate() : undefined} value={date} onChange={event => setDate(event.target.value)} required/>
          {date && <p className={styles.dateChosen} aria-live="polite">{displayDate(date, true)}{option.start_time ? ` · ${displayTime(option.start_time)}` : ''}</p>}
          <p className="mt-1 text-xs text-brown-500">{option.is_live ? 'Live pooja: today only, until its end time.' : `Tap the date to pick any day from ${displayDate(earliest)}. Book at least ${option.lead_time_hours || 0} hours ahead; the next day's list closes at 7:30 PM.`}</p></div>}
      <Field label="Prasadam"><select className="input" value={prasadam} onChange={event => setPrasadam(event.target.value)}>{choices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label={<PublicText>Quantity</PublicText>} hint={quantityHint}><Input type="number" min="1" max="20" value={quantity} onChange={event => setQuantity(event.target.value)} required/></Field>
    </div>
    {prasadam === 'home_delivery' ? <p className="text-xs text-brown-500"><PublicText>We will ask for the delivery address and pincode at checkout.</PublicText></p>
      : !option.prasadam_details?.home_delivery?.enabled && <p className="text-xs text-brown-500"><PublicText>Post / courier delivery is not offered for this pooja.</PublicText></p>}
    {canRepeat && <div className="rounded-xl border border-brown-100 p-4"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={repeat} onChange={e => setRepeat(e.target.checked)}/><PublicText>Repeat this pooja (pay in advance for all dates)</PublicText></label>
      {repeat && <><div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="How often"><select className="input" value={frequency} onChange={e => setFrequency(e.target.value)}>{FREQUENCIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Number of times" hint="2 to 12, first date included"><Input type="number" min="2" max="12" value={count} onChange={e => setCount(e.target.value)} required/></Field></div>
      <p className="mt-2 text-xs text-brown-500">Dates: {dates.join(', ')}</p></>}</div>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="flex gap-2"><button type="submit" disabled={busy} className="btn-p flex-1">{busy ? 'Checking availability…' : `Add to booking · ${money(lineTotal)}`}</button><button type="button" disabled={busy} onClick={onCancel} className="btn-g flex-1"><PublicText>Cancel</PublicText></button></div>
  </form>
}

export function Phase1Checkout({ mode = 'booking' }) {
  const { slug } = useParams()
  const search = useSearchParams()
  const router = useRouter()
  const idempotency = useRef(null)
  const requested = mode === 'donation' ? (search.get('purpose') || '') : (search.get('pooja') || search.get('event') || '')
  const resumeCode = search.get('resume')
  const [listing, setListing] = useState(null)
  const [config, setConfig] = useState(null)
  const [me, setMe] = useState(null)
  const [stars, setStars] = useState([])
  const [family, setFamily] = useState([])
  const [pending, setPending] = useState(null)
  const [step, setStep] = useState(1)
  const [cart, setCart] = useState([])
  const [editing, setEditing] = useState(mode === 'booking' ? requested : '')
  const [showSelection, setShowSelection] = useState(false)
  const selectionDialog = useRef(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const [donation, setDonation] = useState({ purpose: requested, amount: '', name: '', citizenConfirmed: false })
  const [contact, setContact] = useState({ name: '', mobile: '', email: '' })
  const [otp, setOtp] = useState({ challenge: null, code: '' })
  // Delivery goes to the devotee entered above, so only the address and an optional second number are asked.
  const [shipping, setShipping] = useState({ address: '', pincode: '', hasAlternate: false, alternate_mobile: '' })
  const [addressHistory, setAddressHistory] = useState(null)
  const [checkoutErrors, setCheckoutErrors] = useState({})
  const contactForm = useRef(null)
  const focusCheckoutError = useRef(false)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const options = useMemo(() => {
    if (mode === 'donation') return (listing?.donation_purposes || []).map(row => ({ ...row, item_type: 'donation', target_uuid: row.uuid }))
    const poojas = (listing?.poojas || []).filter(row => row.booking_mode === 'online').map(row => ({ ...row, item_type: 'pooja', target_uuid: row.uuid }))
    const specials = (listing?.events || []).filter(row => row.registration_mode === 'paid_booking').flatMap(event => (event.occurrences || []).filter(occurrence => occurrence.status === 'scheduled').map(occurrence => ({ ...event, uuid: occurrence.uuid, target_uuid: occurrence.uuid, item_type: 'special_pooja', event_uuid: event.uuid, occurrence, name_en: `${event.name_en} — ${occurrence.date}` })))
    return [...poojas, ...specials]
  }, [listing, mode])
  const groupCounts = POOJA_GROUPS.map(([key, label]) => [key, label, options.filter(row => key === 'all' || poojaGroup(row) === key).length])
  const showGroups = groupCounts.filter(([key, , count]) => key !== 'all' && count > 0).length > 1
  const visible = options.filter(row => !showGroups || group === 'all' || poojaGroup(row) === group).filter(row => !query || `${row.name_en} ${row.name_ml || ''}`.toLowerCase().includes(query.toLowerCase())
    || row.original_name_en?.toLowerCase().includes(query.toLowerCase()))
  const total = cart.reduce((sum, row) => sum + row.amount, 0)
  const needsAddress = cart.some(row => row.delivery)
  const alternate = shipping.hasAlternate ? shipping.alternate_mobile : ''
  const orderItems = () => cart.map(({ item }) => item.prasadam?.method === 'home_delivery'
    ? { ...item, prasadam: { method: 'home_delivery', recipient_name: contact.name.trim(), mobile: `+91${localMobile(contact.mobile)}`, address: shipping.address, pincode: shipping.pincode, ...(alternate ? { alternate_mobile: `+91${localMobile(alternate)}` } : {}) } } : item)
  const verified = isVerifiedUser(me)
  const addressOwner = verified ? me.uuid : null
  const mobileOptional = verified && !me?.mobile_verified_at
  const labels = mode === 'booking' ? ['Pooja Details', 'Devotee Information', 'Verify Mobile', 'Payment'] : STEPS[mode]
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }, [step])
  useEffect(() => {
    if (step !== 2 || busy || !focusCheckoutError.current) return
    focusCheckoutError.current = false
    const field = contactForm.current?.querySelector('[aria-invalid="true"]:not(:disabled)')
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center' })
  }, [step, busy, checkoutErrors])
  useEffect(() => {
    if (step !== 2 || !needsAddress || !addressOwner || addressHistory?.owner === addressOwner) return
    let active = true
    apiCollection('me/bookings', clientApi).then(bookings => {
      const addresses = new Map()
      for (const booking of bookings) {
        if (!['confirmed', 'completed'].includes(booking.status)) continue
        for (const item of booking.items || []) {
          const delivery = item.prasadam_snapshot
          if (delivery?.method !== 'home_delivery' || typeof delivery.address !== 'string') continue
          const address = delivery.address.trim()
          const pincode = String(delivery.pincode ?? '').trim()
          if (!address || address.length > 500 || !/^[0-9]{6}$/.test(pincode)) continue
          const key = JSON.stringify([address, pincode])
          if (!addresses.has(key)) addresses.set(key, { address, pincode })
        }
      }
      if (active) setAddressHistory({ owner: addressOwner, addresses: [...addresses.values()] })
    }).catch(() => {
      if (active) setAddressHistory({ owner: addressOwner, addresses: [], failed: true })
    })
    return () => { active = false }
  }, [step, needsAddress, addressOwner, addressHistory])
  useEffect(() => {
    const dialog = selectionDialog.current
    if (showSelection && dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [showSelection])
  useEffect(() => {
    if (mode !== 'booking' || !resendSeconds) return
    const timer = window.setInterval(() => setResendSeconds(value => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [mode, resendSeconds])

  function applyProfile(user) {
    setMe(user)
    if (user) {
      setContact(value => ({ name: value.name || user.name || '', mobile: user.mobile_e164 ? localMobile(user.mobile_e164) : value.mobile, email: value.email || user.email || '' }))
      setDonation(value => ({ ...value, name: value.name || user.name || '' }))
      clientApi('me/family-members').then(data => setFamily(data.results || data)).catch(() => setFamily([]))
    }
  }

  useEffect(() => {
    let active = true
    let requestedCatalogue = 0
    let appliedCatalogue = 0
    const getCatalogue = () => Promise.all([
      publicCatalogueApi(`listings/${slug}`),
      publicCatalogueApi('master-values/star').catch(() => []),
    ])
    const applyCatalogue = (version, [data, starRows]) => {
      if (!active || version < appliedCatalogue) return
      appliedCatalogue = version
      setListing(data)
      setStars(starRows)
    }
    const updateLanguage = () => {
      const version = ++requestedCatalogue
      getCatalogue().then(rows => applyCatalogue(version, rows)).catch(() => null)
    }
    window.addEventListener(LANGUAGE_CHANGED, updateLanguage)
    Promise.all([
      getCatalogue(), clientApi('config', { auth: false }),
      readAuth()?.access ? clientApi('me').catch(() => null) : Promise.resolve(null),
      resumeCode ? clientApi(`me/bookings/${resumeCode}`) : Promise.resolve(null),
    ]).then(([catalogue, platform, user, resumed]) => {
      if (!active) return
      applyCatalogue(0, catalogue)
      setConfig(platform); setPending(resumed); applyProfile(user)
      if (mode === 'donation') {
        const purposes = catalogue[0].donation_purposes
        const purpose = purposes?.find(row => row.uuid === requested) || purposes?.[0]
        setDonation(value => ({ ...value, purpose: purpose?.uuid || '', amount: purpose?.suggested_amount || '101' }))
      }
    }).catch(err => { if (active) setError(err.message) })
    return () => {
      active = false
      window.removeEventListener(LANGUAGE_CHANGED, updateLanguage)
    }
  }, [slug, mode, requested, resumeCode])

  // A shared link (?pooja=<code or uuid>) opens that pooja's booking form, e.g. from a festival website.
  const linked = useRef(false)
  useEffect(() => {
    if (mode !== 'booking' || !requested || linked.current || !options.length) return
    linked.current = true
    const wanted = requested.toLowerCase()
    const match = options.find(row => row.uuid === requested || row.event_uuid === requested || row.code?.toLowerCase() === wanted)
    if (!match) { setEditing(''); setError('That pooja is not open for online booking. Choose another below.'); return }
    setEditing(match.uuid)
    window.setTimeout(() => document.getElementById(`pooja-${match.uuid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
  }, [mode, requested, options])

  async function addToCart(option, line) {
    setBusy(true); setError('')
    const item = { item_type: option.item_type, target_uuid: option.target_uuid, quantity: line.quantity, devotee_name: line.devotee_name, star_kind: line.star_value ? 'nakshatra' : '', star_value: line.star_value, prasadam: line.prasadam, ...(option.item_type === 'pooja' ? { service_date: line.service_date } : {}), ...(line.recurrence ? { recurrence: line.recurrence } : {}) }
    const key = `${option.target_uuid}:${line.service_date}`
    try {
      if (cart.some(row => row.key === key)) throw new Error('This pooja is already in your booking for that date. Remove it first to change the details.')
      if (line.recurrence && cart.some(row => row.item.target_uuid === option.target_uuid && line.dates.includes(row.date))) throw new Error('One of these dates is already in your booking for this pooja.')
      const quoted = await clientApi('bookings/quote', { method: 'POST', auth: false, body: { listing_uuid: listing.uuid, items: [item] } })
      const date = option.item_type === 'special_pooja' ? option.occurrence.date : line.recurrence ? `${line.dates.length} dates · ${line.dates[0]} to ${line.dates.at(-1)}` : line.service_date
      setCart(rows => [...rows, { key, item, name: option.name_en, date, devotee: line.devotee_name, star: stars.find(row => row.code === line.star_value)?.name_en || '', quantity: line.quantity, amount: Number(quoted.amount_total), delivery: line.prasadam?.method === 'home_delivery' }])
      setEditing('')
      if (line.who === 'me' || !me) setContact(value => ({ ...value, name: value.name || line.devotee_name, mobile: !me && line.contact_mobile ? line.contact_mobile : value.mobile }))
      // Remember the devotee's own star the first time they give it, so later bookings are prefilled.
      if (line.who === 'me' && line.star_value && me && !me.default_ritual_details?.star_value) {
        const default_ritual_details = { ...(me.default_ritual_details || {}), star_kind: 'nakshatra', star_value: line.star_value }
        clientApi('me', { method: 'PATCH', body: { default_ritual_details } }).then(setMe).catch(() => null)
      }
    } catch (err) { setError(bookingErrorMessage(err)) } finally { setBusy(false) }
  }

  function continueFromChoice(event) {
    event.preventDefault(); setError('')
    if (mode === 'donation') {
      const purpose = options.find(row => row.uuid === donation.purpose)
      if (!purpose || !(Number(donation.amount) > 0)) return setError('Choose a purpose and enter an amount.')
      if (!donation.citizenConfirmed) return setError('Please confirm the donation declaration.')
      setCart([{ key: purpose.uuid, item: { item_type: 'donation', target_uuid: purpose.uuid, amount: String(donation.amount) }, name: purpose.name_en, devotee: donation.name, quantity: 1, amount: Number(donation.amount) }])
      setContact(value => ({ ...value, name: value.name || donation.name }))
    } else if (!cart.length) return setError('Add at least one pooja to continue.')
    setShowSelection(false)
    setStep(2)
  }

  function showCheckoutError(err) {
    const fieldErrors = {}
    const general = []
    for (const { field, message } of checkoutMessages(err.fields)) {
      if (mode === 'booking' && field && contactForm.current?.elements.namedItem(field)) {
        fieldErrors[field] ||= message
      } else {
        general.push(message)
      }
    }
    reportCheckoutFields(fieldErrors)
    setError(general.join(' ') || (Object.keys(fieldErrors).length ? '' : err.message))
  }

  function reportCheckoutFields(errors) {
    focusCheckoutError.current = Boolean(Object.keys(errors).length)
    setCheckoutErrors(errors)
  }

  function checkoutField(name) {
    return {
      name,
      'aria-invalid': checkoutErrors[name] ? true : undefined,
      'aria-describedby': checkoutErrors[name] ? `checkout-error-${name}` : undefined,
      style: checkoutErrors[name] ? { borderColor: '#dc2626' } : undefined,
      onInput: () => {
        if (!checkoutErrors[name]) return
        setCheckoutErrors(previous => {
          const next = { ...previous }
          delete next[name]
          return next
        })
      },
    }
  }

  function checkoutFieldMessage(name) {
    return checkoutErrors[name] && <p id={`checkout-error-${name}`} role="alert" className="mt-1 text-sm font-medium text-red-700">{checkoutErrors[name]}</p>
  }

  async function continueFromContact(event) {
    event.preventDefault(); setError('')
    if (busy) return
    setCheckoutErrors({})
    if (mode === 'booking') {
      const errors = {}
      if (!contact.name.trim()) errors.name = 'Enter your name.'
      if (event.currentTarget.elements.namedItem('email')?.validity.typeMismatch) errors.email = 'Enter a valid email address.'
      if (needsAddress) {
        if (!shipping.address.trim()) errors.address = 'Enter the full delivery address.'
        if (!/^[0-9]{6}$/.test(shipping.pincode)) {
          errors.pincode = 'Enter a 6-digit PIN code.'
        } else {
          const unavailable = cart.find(row => row.delivery && rejectsDeliveryPin(
            options.find(option => option.target_uuid === row.item.target_uuid),
            shipping.pincode,
          ))
          if (unavailable) errors.pincode = `Prasadam delivery for ${unavailable.name} is unavailable at PIN code ${shipping.pincode}. Choose another delivery address.`
        }
        if (shipping.hasAlternate && localMobile(alternate).length !== 10) errors.alternate_mobile = 'Enter a 10-digit alternate mobile number, or untick the box.'
      }
      if ((needsAddress || !mobileOptional || contact.mobile) && localMobile(contact.mobile).length !== 10) {
        errors.mobile = needsAddress ? 'Enter a 10-digit mobile number for delivery.' : 'Enter a 10-digit mobile number.'
      }
      if (Object.keys(errors).length) return reportCheckoutFields(errors)
    }
    const mobileRequired = needsAddress || !mobileOptional || Boolean(contact.mobile)
    if (mode !== 'booking' && mobileRequired && localMobile(contact.mobile).length !== 10) return setError('Enter a 10-digit mobile number.')
    if (needsAddress) {
      // Confirm the temple delivers to this pincode before sending an OTP or taking payment.
      setBusy(true)
      try { await clientApi('bookings/quote', { method: 'POST', auth: false, body: { listing_uuid: listing.uuid, items: orderItems() } }) }
      catch (err) { return showCheckoutError(err) } finally { setBusy(false) }
    }
    if (verified) return setStep(4)
    if (mode === 'booking' && !await sendOtp()) return
    setStep(3)
  }

  async function sendOtp() {
    if (busy) return false
    setBusy(true); setError('')
    try {
      const result = await clientApi('auth/otp/request', { method: 'POST', auth: false, body: { identifier: `+91${localMobile(contact.mobile)}`, country_code: '+91', context: mode } })
      if (result.staff_login_required || result.password_required) throw new Error('This mobile number belongs to a staff account. Sign in with your staff credentials before booking, or use a devotee mobile number.')
      if (result.recaptcha_required) throw new Error('Checkout verification could not be completed. Please refresh and try again.')
      if (!result.otp_sent) throw new Error('OTP could not be sent. Please try again.')
      setOtp({ challenge: result, code: result.debug_otp || '' })
      if (mode === 'booking') setResendSeconds(30)
      return true
    } catch (err) { setError(bookingErrorMessage(err)) } finally { setBusy(false) }
  }

  async function verifyOtp(event) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const result = await clientApi('auth/otp/verify', { method: 'POST', auth: false, body: { identifier: otp.challenge.identifier, challenge_uuid: otp.challenge.challenge_uuid, otp: otp.code, profile: { name: contact.name, ...(contact.email ? { email: contact.email } : {}) } } })
      saveAuth(result); applyProfile(result.user); setStep(4)
    } catch (err) { setError(bookingErrorMessage(err)) } finally { setBusy(false) }
  }

  async function pay(booking) {
    if (new Date(booking.payment_deadline_at) <= new Date()) throw new Error('This booking hold has expired. Create a new booking.')
    let payable = booking
    if (booking.payment_order?.status !== 'open' || new Date(booking.payment_order.expires_at) <= new Date()) {
      payable = await clientApi(`me/bookings/${booking.code}/payment-orders`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() } })
    }
    await openPayment({ booking: payable, config, user: me, mode })
    await clientApi(`me/bookings/${payable.code}/payment-check`, { method: 'POST', body: {} }).catch(() => null)
    router.push(`/receipt/${payable.code}`)
  }

  async function confirmAndPay() {
    setBusy(true); setError('')
    try {
      if (me && !me.name && contact.name) clientApi('me', { method: 'PATCH', body: { name: contact.name } }).catch(() => null)
      idempotency.current ||= crypto.randomUUID()
      const booking = await clientApi('bookings', {
        method: 'POST', headers: { 'Idempotency-Key': idempotency.current, 'X-Client': 'web' },
        body: { listing_uuid: listing.uuid, ...(mode === 'donation' ? { donation_citizen_confirmed: donation.citizenConfirmed } : {}), contact_name: contact.name, contact_email: contact.email, ...(mobileOptional && contact.mobile ? { contact_mobile: `+91${localMobile(contact.mobile)}` } : {}), items: orderItems() },
      })
      setPending(booking)
      await pay(booking)
    } catch (err) { setError(bookingErrorMessage(err)) } finally { setBusy(false) }
  }

  async function resumePayment() {
    setBusy(true); setError('')
    try { await pay(pending) } catch (err) { setError(bookingErrorMessage(err)) } finally { setBusy(false) }
  }

  const alert = error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
  if (!listing) return <PublicShell booking><Wrap><p>{error || 'Loading…'}</p></Wrap></PublicShell>
  if (pending) return <PublicShell booking><Wrap><p className="text-sm font-semibold uppercase tracking-wide text-saffron-600"><PublicText>Payment pending</PublicText></p><h1 className="mt-2 text-3xl font-semibold">Booking {pending.code}</h1><div className="card mt-6 space-y-3 p-6"><p>{pending.listing.name_en}</p><p className="text-sm text-brown-500">{pending.items.map(row => row.item_name_en).join(', ')} · {money(pending.amount_total)}</p><p className="text-sm text-brown-500">Complete payment before {new Date(pending.payment_deadline_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.</p>{alert}<button onClick={resumePayment} disabled={busy} className="btn-p w-full">{busy ? 'Opening Razorpay…' : `Continue payment ${money(pending.amount_total)}`}</button><Link href="/account" className="btn-g w-full"><PublicText>Back to account</PublicText></Link></div></Wrap></PublicShell>

  return <PublicShell booking><main className={mode === 'booking' ? styles.bookingPage : 'mx-auto max-w-3xl px-4 py-8'}>
    <header className={mode === 'booking' ? styles.pageHeader : undefined}><h1 className="text-3xl font-semibold">{listing.name_en}</h1>
    <p className="mt-1 text-sm text-brown-500">{labels[step - 1]} · {listing.code}</p></header>
    <Stepper labels={labels} step={step} original={mode === 'booking'}/>

    {step === 1 && mode === 'booking' && <div className={styles.selectionStage}>
      <section className={styles.section}><h2><PublicText>Available Poojas</PublicText></h2>
        <p className="-mt-2 mb-3 flex items-center gap-2 text-sm text-brown-700"><CalendarDays size={16} className="shrink-0 text-saffron-600"/><PublicText>Choose a pooja, then pick the date you want it performed.</PublicText></p>
        <Input placeholder="Search pooja name" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search poojas"/>
        {showGroups && <div className={styles.poojaFilters} role="group" aria-label="Filter poojas">{groupCounts.filter(([key, , count]) => key === 'all' || count > 0).map(([key, label, count]) => <button type="button" key={key} aria-pressed={group === key} onClick={() => setGroup(key)}>{label} ({count})</button>)}</div>}
        <p className={`${styles.hint} mt-3`}>Showing {visible.length} of {options.length} poojas</p>
      {!options.length && <p className="py-5 text-sm text-brown-500"><PublicText>Online booking is not available for this listing yet.</PublicText></p>}
      {visible.map(option => {
        const special = option.item_type === 'special_pooja'
        const nextDate = special ? option.occurrence.date : earliestDate(option)
        const startsAt = displayTime(special ? option.occurrence.start_time : option.start_time)
        const inCart = cart.filter(row => row.item.target_uuid === option.target_uuid).length
        return <article key={option.uuid} id={`pooja-${option.uuid}`} className={`${styles.poojaCard} ${editing === option.uuid ? 'ring-2 ring-saffron-300' : ''}`}>
        <div className={styles.poojaBody}><div className="min-w-0"><h3>{special ? option.name_en.replace(/ — \d{4}-\d{2}-\d{2}$/, '') : option.name_en}</h3>{option.name_ml && (!option.original_name_en || option.name_ml !== option.name_en) && <p className="ml text-sm text-brown-500">{option.name_ml}</p>}
          <div className={styles.poojaMeta}>{option.is_live && <span className="!bg-amber-100 !text-amber-800">Live today</span>}{special && <span className="!bg-blue-100 !text-blue-800">Special pooja</span>}{startsAt && <span><Clock3 size={12} aria-hidden="true"/>{special ? startsAt : `Starts ${startsAt}`}</span>}{option.lead_time_hours > 0 && !option.is_live && !special && <span>Book {option.lead_time_hours}h ahead</span>}{inCart > 0 && <span className="!bg-emerald-50 !text-emerald-700">✓ {inCart} added</span>}</div>
          <p className={styles.dateCue}><CalendarDays size={15} className="shrink-0 text-saffron-600" aria-hidden="true"/>{special ? <span><PublicText>Held on</PublicText> <b>{displayDate(nextDate)}</b></span> : option.is_live ? <span><b><PublicText>Today only</PublicText></b> · <PublicText>until it ends</PublicText></span> : <span><PublicText>Choose your date</PublicText> · <PublicText>from</PublicText> <b>{displayDate(nextDate)}</b></span>}</p></div>
          <div className={styles.poojaAside}><p className={styles.price}>{money(option.price)}</p>{editing !== option.uuid && <button type="button" disabled={busy} className={styles.addButton} onClick={() => { setEditing(option.uuid); setError('') }} aria-label={`Click here to add ${option.name_en}`}><Plus size={16} aria-hidden="true"/><PublicText>Click here to Add</PublicText></button>}</div></div>
        {editing === option.uuid && <AddForm listingSlug={slug} option={option} me={me} family={family} stars={stars} guestMobile={contact.mobile} busy={busy} error={error} onAdd={line => addToCart(option, line)} onCancel={() => { setEditing(''); setError('') }}/>}
      </article>})}
      {visible.length === 0 && options.length > 0 && <p className="py-5 text-sm text-brown-500"><PublicText>No poojas match your search.</PublicText></p>}
      {!editing && !showSelection && alert}</section>
      {cart.length > 0 && <button type="button" className={styles.summaryBar} aria-haspopup="dialog" aria-controls="selected-poojas-dialog" aria-expanded={showSelection} onClick={() => setShowSelection(true)}>
        <span className={styles.summaryInfo} aria-live="polite"><strong>{cart.length} Pooja{cart.length > 1 ? 's' : ''} added</strong><span>Total {money(total)}</span></span><span className={styles.summaryContinue}>Continue Booking →</span>
      </button>}
      {showSelection && <dialog id="selected-poojas-dialog" ref={selectionDialog} className={styles.selectionDialog} aria-labelledby="selected-poojas-title" onCancel={() => setShowSelection(false)} onClick={event => { if (event.target === event.currentTarget) setShowSelection(false) }}>
      <form onSubmit={continueFromChoice}>
        <div className={styles.selectionHeader}><h2 id="selected-poojas-title"><PublicText>Selected Poojas</PublicText></h2><button type="button" className="btn-g" aria-label="Close selected poojas" onClick={() => setShowSelection(false)}>✕</button></div>
        {cart.length ? <ul>{cart.map(row => <li key={row.key} className={styles.summaryItem}><b>{row.name}</b><p>{row.devotee} · {row.star || 'Star not specified'}</p><p>{row.date} · Qty {row.quantity} · {money(row.amount)}</p><div className={styles.summaryActions}><button type="button" className="text-red-700 underline" aria-label={`Remove ${row.name} for ${row.devotee}`} onClick={() => setCart(rows => rows.filter(item => item.key !== row.key))}><PublicText>Remove</PublicText></button></div></li>)}</ul> : <p className={styles.hint}><PublicText>No poojas added yet.</PublicText></p>}
        <div className={styles.total}><span><PublicText>Total</PublicText></span><span>{money(total)}</span></div>
        {alert}<button className="btn-p mt-4 w-full" disabled={!cart.length || busy}><PublicText>Continue Booking</PublicText></button>
        <button type="button" className="btn-g mt-2 w-full" onClick={() => setShowSelection(false)}><PublicText>Add more poojas</PublicText></button>
        <p className={`${styles.hint} mt-3`}>TempleAddress fee ₹0. Razorpay shows any payment-method charge before you pay.</p>
      </form></dialog>}
    </div>}

    {step === 1 && mode === 'donation' && <form onSubmit={continueFromChoice} className="card mt-6 space-y-4 p-6">
      <Field label={<PublicText>Donation purpose</PublicText>}><select className="input" value={donation.purpose} onChange={event => { const purpose = options.find(row => row.uuid === event.target.value); setDonation(value => ({ ...value, purpose: event.target.value, amount: purpose?.suggested_amount || value.amount })) }} required>{options.map(row => <option key={row.uuid} value={row.uuid}>{row.name_en}</option>)}</select></Field>
      <Field label="Amount ₹"><Input type="number" min="1" step="0.01" value={donation.amount} onChange={event => setDonation(value => ({ ...value, amount: event.target.value }))} required/></Field>
      <div className="flex flex-wrap gap-2">{[101, 251, 501, 1001].map(value => <button type="button" key={value} className="btn-g" onClick={() => setDonation(row => ({ ...row, amount: String(value) }))}>₹{value}</button>)}</div>
      <Field label="Donor name"><Input value={donation.name} onChange={event => setDonation(value => ({ ...value, name: event.target.value }))} maxLength={160} required/></Field>
      <p className="text-xs text-brown-500">TempleAddress fee ₹0. You receive an official payment receipt.</p>
      <label className="flex items-start gap-3 rounded-xl border border-brown-100 p-4"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0" required checked={donation.citizenConfirmed} onChange={event => setDonation(value => ({ ...value, citizenConfirmed: event.target.checked }))}/><span><PublicText>I confirm that I am an Indian citizen and that I am donating my own funds through normal banking channels.</PublicText></span></label>
      {alert}<button className="btn-p w-full">Continue · {money(donation.amount)}</button>
    </form>}

    {step === 2 && <form ref={contactForm} noValidate={mode === 'booking'} onSubmit={continueFromContact} className={mode === 'booking' ? `${styles.section} ${styles.formCard} space-y-4` : 'card mt-6 space-y-4 p-6'}>
      <h2 className="text-xl font-semibold">{mode === 'booking' ? 'Devotee Information' : 'Contact details'}</h2>
      <p className="text-sm text-brown-500"><PublicText>Your receipt and booking updates go to this contact.</PublicText></p>
      <Field label={<PublicText>Your name</PublicText>}><Input {...checkoutField('name')} value={contact.name} onChange={event => setContact(value => ({ ...value, name: event.target.value }))} maxLength={160} disabled={busy} required/>{checkoutFieldMessage('name')}</Field>
      <Field label={mobileOptional && !needsAddress ? 'Mobile number (optional)' : 'Mobile number'} hint={me?.mobile_verified_at ? 'Verified with OTP' : mobileOptional ? 'Signed in with Google. Add a number for WhatsApp/SMS booking updates.' : 'We will send an OTP to verify this number.'}><div className="flex"><span className="input w-16 shrink-0 rounded-r-none bg-brown-50 text-center">+91</span><Input {...checkoutField('mobile')} value={contact.mobile} onChange={event => setContact(value => ({ ...value, mobile: event.target.value.replace(/\D/g, '').slice(0, 10) }))} inputMode="tel" disabled={Boolean(me?.mobile_verified_at) || busy} required={!mobileOptional || needsAddress} placeholder="98765 43210"/></div>{checkoutFieldMessage('mobile')}</Field>
      {(mode !== 'booking' || !me) && <Field label={<PublicText>Email</PublicText>} hint="Optional, for the receipt"><Input {...checkoutField('email')} type="email" value={contact.email} onChange={event => setContact(value => ({ ...value, email: event.target.value }))} disabled={busy}/>{checkoutFieldMessage('email')}</Field>}
      {needsAddress && <fieldset className="grid gap-3 rounded-xl border border-brown-100 p-4 sm:grid-cols-2"><legend className="px-1 text-sm font-semibold"><PublicText>Prasadam delivery address</PublicText></legend>
        {addressOwner && addressHistory?.owner === addressOwner && addressHistory.addresses.length > 0 && (
          <Field label="Delivery address" hint="Choose a previous address and edit the fields below, or enter a new address." className="sm:col-span-2">
            <select className="input" value={shipping.selectedAddress ?? ''} onChange={event => {
              const selectedAddress = event.target.value
              const previous = selectedAddress === '' ? null : addressHistory.addresses[Number(selectedAddress)]
              setShipping({ selectedAddress, address: previous?.address ?? '', pincode: previous?.pincode ?? '', hasAlternate: false, alternate_mobile: '' })
              setCheckoutErrors(previous => Object.fromEntries(Object.entries(previous).filter(([name]) => !['address', 'pincode', 'alternate_mobile'].includes(name))))
            }} disabled={busy}>
              <option value="">Enter a new address</option>
              {addressHistory.addresses.map(({ address, pincode }, index) => (
                <option key={index} value={index}>{address.replace(/\s+/g, ' ')} · {pincode}</option>
              ))}
            </select>
          </Field>
        )}
        {addressOwner && addressHistory?.owner === addressOwner && addressHistory.failed && (
          <p className="text-sm text-brown-500 sm:col-span-2">Previous addresses could not be loaded. Enter your address below.</p>
        )}
        <Field label="Full address" className="sm:col-span-2"><textarea {...checkoutField('address')} className="input" rows={3} value={shipping.address} onChange={e => setShipping(a => ({ ...a, address: e.target.value }))} maxLength={500} placeholder="House name, street, post office, district" disabled={busy} required/>{checkoutFieldMessage('address')}</Field>
        <Field label="PIN code"><Input {...checkoutField('pincode')} value={shipping.pincode} onChange={e => setShipping(a => ({ ...a, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))} inputMode="numeric" pattern="[0-9]{6}" disabled={busy} required/>{checkoutFieldMessage('pincode')}</Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={shipping.hasAlternate} onChange={e => { setShipping(a => ({ ...a, hasAlternate: e.target.checked })); checkoutField('alternate_mobile').onInput() }} disabled={busy}/><PublicText>Add an alternate mobile number</PublicText></label>
        {shipping.hasAlternate && <Field label="Alternate mobile number"><Input {...checkoutField('alternate_mobile')} value={shipping.alternate_mobile} onChange={e => setShipping(a => ({ ...a, alternate_mobile: e.target.value.replace(/\D/g, '').slice(0, 10) }))} inputMode="tel" pattern="[0-9]{10}" disabled={busy} required/>{checkoutFieldMessage('alternate_mobile')}</Field>}
      </fieldset>}
      {mode === 'booking' && <div><h2><PublicText>Order Summary</PublicText></h2><div className="flex justify-between text-sm"><span>Poojas ({cart.length})</span><span>{money(total)}</span></div><div className={styles.total}><span><PublicText>Total</PublicText></span><span>{money(total)}</span></div></div>}
      {alert}<div className="flex gap-2"><button type="button" disabled={busy} className="btn-g flex-1" onClick={() => setStep(1)}><PublicText>Back</PublicText></button><button disabled={busy} className="btn-p flex-1">{mode === 'booking' && !verified ? (busy ? 'Sending OTP…' : 'Send OTP & continue') : 'Continue'}</button></div>
    </form>}

    {step === 3 && <form onSubmit={verifyOtp} className={mode === 'booking' ? `${styles.section} ${styles.formCard} ${styles.verify} space-y-4` : 'card mt-6 space-y-4 p-6'}>
      {mode === 'booking' && <div className={styles.centerIcon}><Phone size={42}/></div>}
      <h2 className="text-xl font-semibold"><PublicText>Verify your mobile</PublicText></h2>
      <p className="text-sm text-brown-500">+91 {contact.mobile} · New devotee accounts are created automatically.</p>
      {otp.challenge && (mode === 'booking' ? <OtpInput value={otp.code} onChange={code => setOtp(value => ({ ...value, code }))} disabled={busy} hint={otp.challenge.debug_otp ? `Local test OTP: ${otp.challenge.debug_otp}` : `Sent to ${otp.challenge.destination}`}/> : <Field label="6-digit OTP" hint={otp.challenge.debug_otp ? `Local test OTP: ${otp.challenge.debug_otp}` : `Sent to ${otp.challenge.destination}`}><Input value={otp.code} onChange={event => setOtp(value => ({ ...value, code: event.target.value.replace(/\D/g, '').slice(0, 6) }))} inputMode="numeric" autoComplete="one-time-code" required autoFocus/></Field>)}
      {alert}
      {otp.challenge ? <button disabled={busy || otp.code.length !== 6} className="btn-p w-full">{busy ? 'Verifying…' : 'Verify & continue'}</button> : <button type="button" onClick={sendOtp} disabled={busy} className="btn-p w-full">{busy ? 'Sending…' : 'Send OTP'}</button>}
      {mode === 'booking' && otp.challenge && <button type="button" disabled={busy || resendSeconds > 0} onClick={sendOtp} className="text-sm text-saffron-700 underline">{resendSeconds ? `Resend OTP in ${resendSeconds}s` : 'Resend OTP'}</button>}
      <button type="button" className="btn-g w-full" onClick={() => { setStep(2); setOtp({ challenge: null, code: '' }) }}><PublicText>Back</PublicText></button>
    </form>}

    {step === 4 && <section className={mode === 'booking' ? `${styles.section} ${styles.formCard} space-y-4` : 'card mt-6 space-y-4 p-6'}>
      {mode === 'booking' && <div className="text-center"><div className={styles.centerIcon}><CreditCard size={42}/></div><h2><PublicText>Complete Payment</PublicText></h2><p className={styles.hint}><PublicText>Secure online payment checkout</PublicText></p></div>}
      <h2 className="text-xl font-semibold">{mode === 'booking' ? 'Order Summary' : 'Summary'}</h2>
      <ul className="divide-y">{cart.map(row => <li key={row.key} className="flex justify-between gap-3 py-3 text-sm"><span><b>{row.name}</b>{mode === 'booking' && <span className="block text-brown-500">{row.date} · {row.devotee}{row.star ? ` · ${row.star}` : ''} · × {row.quantity}</span>}</span><b>{money(row.amount)}</b></li>)}</ul>
      <div className="flex justify-between border-t pt-3 text-lg font-semibold"><span><PublicText>Total</PublicText></span><span>{money(total)}</span></div>
      <p className="text-xs text-brown-500">TempleAddress convenience fee ₹0. Razorpay may add a payment-method charge, shown in its secure window before you pay.</p>
      <p className="text-sm">{[contact.name, contact.mobile && `+91 ${contact.mobile}`, contact.email].filter(Boolean).join(' · ')}</p>
      {needsAddress && <p className="text-sm"><b>Prasadam by post / courier to:</b> {contact.name}, {shipping.address} - {shipping.pincode} · +91 {contact.mobile}{alternate ? ` / +91 ${alternate}` : ''}</p>}
      {alert}
      <div className="flex gap-2"><button type="button" className="btn-g flex-1" onClick={() => setStep(2)}><PublicText>Back</PublicText></button><button onClick={confirmAndPay} disabled={busy} className="btn-p flex-1">{busy ? 'Opening Razorpay…' : `Pay ${money(total)}`}</button></div>
    </section>}
  </main></PublicShell>
}

export function Phase1Receipt() {
  const { bookingCode } = useParams()
  const router = useRouter()
  const [booking, setBooking] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  async function shareReceipt() {
    setSharing(true)
    try {
      const blob = await clientApi(`me/receipts/${receipt.number}/pdf`, { responseType: 'blob' })
      const file = new File([blob], `${receipt.number}.pdf`, { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TempleAddress Booking Receipt', files: [file] })
      else if (navigator.share) await navigator.share({ title: 'TempleAddress Booking Receipt', text: `Receipt ${receipt.number} · Booking ${receipt.snapshot.booking_code} · ${receipt.snapshot.currency} ${receipt.snapshot.amount}` })
      else await downloadPdf()
    } catch (err) { if (err.name !== 'AbortError') setError(err.message) } finally { setSharing(false) }
  }
  async function downloadPdf() {
    try {
      const response = await fetch(`${API_ORIGIN}/me/receipts/${receipt.number}/pdf`, { headers: { Authorization: `Bearer ${readAuth()?.access}` } })
      if (!response.ok) throw new Error('Could not download the receipt PDF.')
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${receipt.number}.pdf`; anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) { setError(err.message) }
  }
  useEffect(() => {
    if (!requireAuth(router, `/receipt/${bookingCode}`)) return
    let cancelled = false; let timer
    async function load(attempt = 0) {
      try {
        // While unpaid, ask the server to check Razorpay directly; it never trusts the browser's success callback.
        const current = await clientApi(`me/bookings/${bookingCode}`)
        const row = current.status === 'payment_pending' && !current.receipt_number
          ? await clientApi(`me/bookings/${bookingCode}/payment-check`, { method: 'POST', body: {} }).catch(() => current)
          : current
        if (cancelled) return
        setBooking(row)
        if (row.receipt_number) setReceipt(await clientApi(`me/receipts/${row.receipt_number}`))
        else if (attempt < 15) timer = window.setTimeout(() => load(attempt + 1), 2000)
        else if (row.status === 'payment_pending') setError('Payment has not been confirmed. You can continue it from My Account while the hold is valid.')
        else setError('Payment confirmation is still pending. Check My Account shortly.')
      } catch (err) { if (!cancelled) setError(err.message) }
    }
    load()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [router, bookingCode])
  return <PublicShell><main className={styles.receiptPage}>
    <div className={styles.toolbar}><Link href="/account" className="font-semibold"><PublicText>Back to account</PublicText></Link>{receipt && <div className="flex flex-wrap gap-2"><button className="btn-g" onClick={downloadPdf}><Download size={16}/><PublicText>Download PDF</PublicText></button><button className="btn-g" onClick={() => window.print()}><Printer size={16}/><PublicText>Print</PublicText></button><a className="btn-wa" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`TempleAddress Receipt ${receipt.number}\nBooking: ${receipt.snapshot.booking_code}\nPaid: ${receipt.snapshot.currency} ${receipt.snapshot.amount}`)}`}><Share2 size={16}/><PublicText>WhatsApp</PublicText></a><button className="btn-g" disabled={sharing} onClick={shareReceipt}>{sharing ? 'Preparing…' : 'Share'}</button></div>}</div>
    {error && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-amber-800">{error}</p>}
    {!receipt && !error && <p className="mt-5">Waiting for Razorpay confirmation…</p>}
    {receipt && <article id="booking-receipt" className={styles.receiptCard}>
      <header className={styles.receiptBrand}><ReceiptIdentity details={receipt.snapshot.listing || booking?.listing || {}} title={receipt.document_title || "Temple Cash Receipt"} number={receipt.number}/><span className={styles.status}>{booking?.status?.replaceAll('_', ' ')}</span></header>
      <div className={styles.meta}><p><b><PublicText>Booking Code:</PublicText></b> {receipt.snapshot.booking_code}</p><p><b><PublicText>Issued:</PublicText></b> {new Date(receipt.issued_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p><p><b><PublicText>Name:</PublicText></b> {booking?.contact_name || '—'}</p><p><b><PublicText>Mobile:</PublicText></b> {booking?.contact_mobile || '—'}</p></div>
      <section className={styles.receiptSection}><h2><PublicText>Temple Receipt</PublicText></h2><p className={styles.hint}><PublicText>Booking items and amounts recorded at payment.</PublicText></p><div className={styles.tableScroll}><table className={styles.itemTable}><thead><tr><th scope="col"><PublicText>Item</PublicText></th><th scope="col"><PublicText>Code</PublicText></th><th scope="col"><PublicText>Qty</PublicText></th><th scope="col"><PublicText>Amount</PublicText></th></tr></thead><tbody>{receipt.snapshot.items?.map((row, index) => <tr key={`${row.code}:${index}`}><td>{row.name}</td><td>{row.code}</td><td>{row.quantity}</td><td>{receipt.snapshot.currency} {row.amount}</td></tr>)}</tbody></table></div><div className={styles.total}><span><PublicText>Booking Amount</PublicText></span><span>{receipt.snapshot.currency} {receipt.snapshot.amount}</span></div></section>
      {booking?.items?.length > 0 && <section className={styles.receiptSection}><h2><PublicText>Current Booking Details</PublicText></h2><p className={styles.hint}><PublicText>Devotee and ritual details include any saved booking corrections.</PublicText></p><div className={styles.tableScroll}><table className={styles.itemTable}><thead><tr>{['Item', 'Name', 'Star', 'Booking Date', 'Delivery', 'Qty'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{booking.items.map(item => <tr key={item.uuid}><td>{item.item_name_en}</td><td>{item.devotee_name || '—'}</td><td>{item.star_value || '—'}</td><td>{item.service_date || '—'}{item.service_time ? ` ${item.service_time.slice(0, 5)}` : ''}</td><td>{deliveryLabel(item.prasadam_snapshot)}</td><td>{item.quantity}</td></tr>)}</tbody></table></div></section>}
      <section className={styles.receiptSection}><h2><PublicText>Payment Details</PublicText></h2><div className={styles.invoiceRow}><span><PublicText>Payment ID</PublicText></span><b>{receipt.snapshot.provider_payment_id || '—'}</b></div><div className={styles.invoiceRow}><span><PublicText>Paid on</PublicText></span><span>{receipt.snapshot.paid_at ? new Date(receipt.snapshot.paid_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</span></div><div className={styles.total}><span><PublicText>Paid Amount</PublicText></span><span>{receipt.snapshot.currency} {receipt.snapshot.amount}</span></div></section>
      <div className={`${styles.hint} mt-5 space-y-1`}>
        <p><PublicText>Platform convenience fee</PublicText> · {receipt.snapshot.currency} 0.00</p>
        {receipt.snapshot.payment_method && <p><PublicText>Payment method</PublicText> · {receipt.snapshot.payment_method.toUpperCase()}</p>}
        {Number(receipt.snapshot.payment_provider_charge) > 0 && <p><PublicText>Separate payment provider charge</PublicText> · {receipt.snapshot.currency} {receipt.snapshot.payment_provider_charge}</p>}
        <p><PublicText>GST on platform fee</PublicText> · {receipt.snapshot.currency} 0.00</p>
        {receipt.document_title === 'Donation Cash Receipt' && <p><PublicText>No goods or services were provided in return for this donation.</PublicText></p>}
        {receipt.snapshot.donation_declaration_at && <p><PublicText>Indian citizenship and source of funds self-declaration received.</PublicText></p>}
      </div>
      <p className={`${styles.hint} mt-5`}><PublicText>Generated by TempleAddress on behalf of</PublicText> {receipt.snapshot.listing?.name_en || booking?.listing?.name_en || 'the listing'}.</p>
      {receipt.snapshot.listing?.footer && <p className={`${styles.hint} mt-2 whitespace-pre-line`}>{receipt.snapshot.listing.footer}</p>}
    </article>}
    {receipt && <nav aria-label="Receipt actions" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center print:hidden">
      <ListingReturnLink listing={booking?.listing} prominent/>
      <div className="flex flex-wrap gap-3">
        {booking?.listing.slug && <Link href={`/${booking.items.every(item => item.item_type === 'donation') ? 'donate' : 'book'}/${booking.listing.slug}`} className="btn-g"><PublicText>Book again</PublicText></Link>}
        <Link href="/temples" className="btn-g"><PublicText>View temples</PublicText></Link>
      </div>
    </nav>}
  </main></PublicShell>
}
