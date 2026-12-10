'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Suspense, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  BadgeCheck, BarChart3, CalendarDays, ChevronLeft, ChevronRight, Clock3, ExternalLink, Gift, Landmark,
  HandHeart, Mail, MapPin, MessageCircle, Phone, Share2, ShieldCheck, Sparkles, UserRound, X,
} from 'lucide-react'

import { clientApi, readAuth } from '@/lib/client-api'
import { PublicShell } from '@/components/ui'
import PublicText from '@/components/PublicText'
import { listingPath, openingText } from '@/lib/catalogue'
import { AppointmentPanel, ClaimPanel, SponsorPanel } from './ListingPhase2'
import FestivalSponsorship from './FestivalSponsorship'

import { useDemoPortals } from '@/components/DemoPortalGate'

const tabKeys = ['basic', 'details', 'contact', 'donations', 'poojas', 'programme-sponsorships']
const tabs = ['Basic Info', 'Details', 'Contact', 'Donations', 'Poojas', 'Programme Sponsorships']

function Fact({ label, value }) {
  return <div><dt className="text-xs font-semibold uppercase tracking-wide text-brown-500"><PublicText>{label}</PublicText></dt><dd className="mt-1 font-semibold text-brown-900">{value || <PublicText>Not published</PublicText>}</dd></div>
}

function Metric({ label, value }) {
  return <div className="rounded-xl bg-brown-50 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-brown-500">{label}</p><p className="mt-1 text-xl font-bold">{value ?? 0}</p></div>
}

function Gallery({ images, listingName }) {
  const dialogRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(null)
  const isOpen = activeIndex !== null

  useEffect(() => {
    if (!isOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [isOpen])

  function open(index) {
    setActiveIndex(index)
    dialogRef.current?.showModal()
  }

  function move(offset) {
    setActiveIndex(index => (index + offset + images.length) % images.length)
  }

  return <section className="card p-5"><h3 className="font-semibold"><PublicText>Gallery</PublicText></h3>{images.length ? <>
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{images.map((image, index) => <button type="button" key={image.uuid} onClick={() => open(index)} aria-label={`Preview ${image.caption || `${listingName} photo ${index + 1}`}`} className={`relative overflow-hidden rounded-xl bg-brown-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron-600 ${index === 0 ? 'col-span-2 row-span-2 aspect-square' : 'aspect-square'}`}><Image src={image.url} alt={image.caption || `${listingName} photo ${index + 1}`} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition duration-300 hover:scale-105"/></button>)}</div>
    <dialog ref={dialogRef} aria-label={`${listingName} gallery preview`} onClose={() => setActiveIndex(null)} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }} onKeyDown={event => { if (images.length > 1 && event.key === 'ArrowRight') { event.preventDefault(); move(1) } if (images.length > 1 && event.key === 'ArrowLeft') { event.preventDefault(); move(-1) } }} className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/95">
      {activeIndex !== null && <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6"><p aria-live="polite" className="text-sm">{activeIndex + 1} / {images.length}</p><button type="button" autoFocus onClick={() => dialogRef.current?.close()} aria-label="Close image preview" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><X size={24}/></button></div>
        <div className="relative min-h-0 flex-1"><Image src={images[activeIndex].url} alt={images[activeIndex].caption || `${listingName} photo ${activeIndex + 1}`} fill sizes="100vw" className="object-contain"/>
          {images.length > 1 && <><button type="button" onClick={() => move(-1)} aria-label="Previous image" className="absolute left-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:left-5"><ChevronLeft size={28}/></button><button type="button" onClick={() => move(1)} aria-label="Next image" className="absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:right-5"><ChevronRight size={28}/></button></>}
        </div>
        <p className="min-h-[3rem] px-4 py-3 text-center text-sm text-white/90">{images[activeIndex].caption || '\u00a0'}</p>
      </div>}
    </dialog>
  </> : <p className="mt-2 text-sm text-brown-500"><PublicText>Verified gallery images have not been published.</PublicText></p>}</section>
}

function ContactPanel({ listing }) {
  const [contact, setContact] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)

  useEffect(() => {
    setAuthenticated(Boolean(readAuth()?.access))
  }, [])

  async function reveal() {
    setLoading(true)
    setError('')
    try {
      setContact(await clientApi(`listings/${listing.slug}/contact-reveals`, { method: 'POST', body: {} }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return <div className="card p-5">
    <div className="flex items-center gap-2"><ShieldCheck size={18} className="text-emerald-600"/><h3 className="font-semibold"><PublicText>Official contact</PublicText></h3></div>
    {!contact && <>
      {(listing.contact?.phone || listing.contact?.whatsapp || listing.contact?.email) && <ul className="mt-3 space-y-1 text-sm font-medium">
        {listing.contact.phone && <li className="flex items-center gap-2"><Phone size={15}/>{listing.contact.phone}</li>}
        {listing.contact.whatsapp && <li className="flex items-center gap-2"><MessageCircle size={15}/>{listing.contact.whatsapp}</li>}
        {listing.contact.email && <li className="flex items-center gap-2"><Mail size={15}/>{listing.contact.email}</li>}
      </ul>}
      <p className="mt-2 text-sm text-brown-500">Contact details are protected from bots. Sign in with a verified mobile or Google account to reveal the approved phone, WhatsApp or email.</p>
      {authenticated
        ? <button type="button" onClick={reveal} disabled={loading} className="btn-g mt-4 w-full">{loading ? 'Checking…' : 'Reveal contact'}</button>
        : <Link href={`/login?next=/t/${listing.slug}`} className="btn-g mt-4 w-full"><PublicText>Login to reveal</PublicText></Link>}
    </>}
    {contact && <div className="mt-4 space-y-2 text-sm">
      {contact.phone && <a className="btn-g w-full" href={`tel:${contact.phone}`}><Phone size={16}/>{contact.phone}</a>}
      {contact.whatsapp && <a className="btn-wa w-full" href={`https://wa.me/${contact.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={16}/><PublicText>WhatsApp</PublicText></a>}
      {contact.email && <a className="btn-g w-full" href={`mailto:${contact.email}`}><Mail size={16}/>{contact.email}</a>}
      {!contact.phone && !contact.whatsapp && !contact.email && <p className="rounded-xl bg-brown-50 p-3 text-brown-500"><PublicText>The listing has not published an official contact yet.</PublicText></p>}
    </div>}
    {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
  </div>
}

function EnquiryForm({ listing }) {
  const [form, setForm] = useState({ name: '', mobile: '', email: '', message: '' })
  const [status, setStatus] = useState('')

  async function submit(event) {
    event.preventDefault()
    setStatus('Sending…')
    try {
      await clientApi(`listings/${listing.slug}/enquiries`, { method: 'POST', auth: false, body: { ...form, source: 'listing_page' } })
      setForm({ name: '', mobile: '', email: '', message: '' })
      setStatus('Enquiry sent successfully.')
    } catch (error) {
      setStatus(error.message)
    }
  }

  return <form onSubmit={submit} className="card space-y-3 p-5">
    <h3 className="font-semibold"><PublicText>Quick enquiry</PublicText></h3>
    <p className="text-sm text-brown-500"><PublicText>Send a message to the listing team. This does not create a paid service booking.</PublicText></p>
    <div className="grid gap-3 sm:grid-cols-2"><input required className="input" aria-label="Your name" placeholder="Your name" value={form.name} onChange={event => setForm({...form, name: event.target.value})}/><input required className="input" aria-label="Mobile number" placeholder="Mobile number" value={form.mobile} onChange={event => setForm({...form, mobile: event.target.value})}/></div>
    <input className="input" type="email" aria-label="Email" placeholder="Email (optional)" value={form.email} onChange={event => setForm({...form, email: event.target.value})}/>
    <textarea required rows={3} className="input" aria-label="Message" placeholder={`I have an enquiry about ${listing.name_en}.`} value={form.message} onChange={event => setForm({...form, message: event.target.value})}/>
    <button className="btn-p" type="submit"><PublicText>Send enquiry</PublicText></button>
    {status && <p className="text-sm text-brown-600" role="status">{status}</p>}
  </form>
}

// Mobile only: the booking sidebar sits far below the tabs, so a floating button keeps the offerings one tap away.
// It sits above the "Ask TempleAddress" button (bottom-right, z-40), clear of WhatsApp (bottom-left); the cookie banner (z-50) covers it until answered.
function MobileOfferButton({ actions }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = event => { if (event.type === 'keydown' ? event.key === 'Escape' : !root.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  if (!actions.length) return null
  const itemClass = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-brown-900 hover:bg-saffron-50 focus-visible:bg-saffron-50 focus-visible:outline-none'
  return <div ref={root} className="fixed bottom-[4.75rem] right-5 z-40 flex flex-col items-end gap-2 lg:hidden">
    {open && <div id="listing-offer-menu" className="w-60 rounded-2xl bg-white p-2 shadow-soft ring-1 ring-brown-200">
      <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-brown-500"><PublicText>Choose an offering</PublicText></p>
      {actions.map(({ key, label, href, onSelect, Icon }) => {
        const content = <><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-saffron-100 text-saffron-700"><Icon size={16} aria-hidden="true"/></span><PublicText>{label}</PublicText></>
        return href
          ? <Link key={key} href={href} className={itemClass} onClick={() => setOpen(false)}>{content}</Link>
          : <button key={key} type="button" className={itemClass} onClick={() => { setOpen(false); onSelect() }}>{content}</button>
      })}
    </div>}
    <button type="button" aria-expanded={open} aria-controls="listing-offer-menu" onClick={() => setOpen(value => !value)} className="flex items-center gap-2 rounded-full bg-saffron-500 px-4 py-3 text-sm font-bold text-white shadow-soft ring-2 ring-white transition hover:bg-saffron-600 focus-visible:outline-none focus-visible:ring-gold-400">
      {open ? <X size={16} aria-hidden="true"/> : <HandHeart size={16} aria-hidden="true"/>}<PublicText>Book / Offer</PublicText>
    </button>
  </div>
}

export default function ListingDetailClient({ listing }) {
  const demoPortals = useDemoPortals()
  const showNearby = demoPortals || (listing.listing_type === 'temple' && Boolean(listing.nearby_places?.length))
  const [tab, setTab] = useState(0)
  const isFestival = listing.listing_type === 'festival'
  useEffect(() => {
    function restoreTab() {
      const url = new URL(window.location.href)
      const key = url.searchParams.get('tab') || (url.hash === '#festival-sponsorship' ? 'programme-sponsorships' : '')
      const index = tabKeys.indexOf(key)
      setTab(index === 5 && !isFestival ? 0 : Math.max(0, index))
    }
    restoreTab()
    window.addEventListener('popstate', restoreTab)
    return () => window.removeEventListener('popstate', restoreTab)
  }, [listing.slug, isFestival])

  function selectTab(index) {
    const url = new URL(window.location.href)
    if (index) url.searchParams.set('tab', tabKeys[index])
    else url.searchParams.delete('tab')
    if (index !== 5) {
      url.searchParams.delete('programme')
      url.searchParams.delete('share')
      if (url.hash === '#festival-sponsorship') url.hash = ''
    }
    window.history.replaceState(null, '', url)
    setTab(index)
  }
  const gallery = listing.gallery || []
  const hero = listing.cover || gallery[0]?.url
  const profile = listing.temple_profile || {}
  const periods = profile.opening_periods || listing.opening_periods || []
  const hours = openingText(periods) || 'Timings not published'
  const mapQuery = listing.latitude && listing.longitude ? `${listing.latitude},${listing.longitude}` : `${listing.original_name_en ?? listing.name_en}, ${listing.original_address ?? listing.address}`
  const mapsSearch = listing.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
  const pageUrl = `https://templeaddress.com${listingPath(listing)}`
  const listingLabel = listing.listing_type === 'service' ? 'Service' : listing.listing_type === 'festival' ? 'Festival' : 'Temple'
  const onlinePoojas = (listing.poojas || []).filter(item => item.booking_mode === 'online')
  const canBook = listing.booking_enabled && (onlinePoojas.length > 0 || (listing.events || []).some(event => event.registration_mode === 'paid_booking'))
  const canDonate = listing.donation_enabled && (listing.donation_purposes || []).length > 0

  const offerActions = [
    ...(canBook ? [{ key: 'book', label: 'Book Pooja', href: `/book/${listing.slug}`, Icon: Sparkles }] : []),
    ...(canDonate ? [{ key: 'donate', label: 'Donation', href: `/donate/${listing.slug}`, Icon: Gift }] : []),
    ...(isFestival ? [{ key: 'sponsor', label: 'Sponsor festival programme', Icon: CalendarDays, onSelect: () => { selectTab(5); window.setTimeout(() => document.getElementById('listing-sections')?.scrollIntoView({ behavior: 'smooth' }), 50) } }] : []),
  ]

  async function share() {
    await clientApi(`listings/${listing.slug}/share`, { method: 'POST', auth: false, body: {} }).catch(() => null)
    if (navigator.share) await navigator.share({ title: listing.name_en, url: pageUrl }).catch(() => null)
    else await navigator.clipboard?.writeText(pageUrl)
  }

  return <PublicShell><main className="mx-auto max-w-6xl px-4 py-6">
    <section className="relative min-h-[330px] overflow-hidden rounded-3xl bg-temple-grad text-white">
      {hero && <Image src={hero} alt={listing.name_en} fill priority sizes="(max-width: 1200px) 100vw, 1152px" className="object-cover"/>}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/20"/>
      <div className="relative flex min-h-[330px] flex-col justify-end p-6 md:p-10">
        <div className="flex flex-wrap gap-2"><span className="pill bg-emerald-50 text-emerald-700"><BadgeCheck size={12}/><PublicText>Verified</PublicText></span><span className="pill bg-white/90 text-brown-900">{listing.code}</span>{listing.category?.name_en && <span className="pill bg-blue-50 text-blue-800">{listing.category.name_en}</span>}</div>
        <h1 className="mt-5 max-w-4xl text-4xl font-semibold md:text-5xl">{listing.name_en}</h1>
        {listing.name_ml && (!listing.original_name_en || listing.name_ml !== listing.name_en) && <p className="ml mt-2 text-xl text-white/90">{listing.name_ml}</p>}
        {listing.review_summary?.count > 0 && <p className="mt-3 text-sm text-white/90">{listing.review_summary.average.toFixed(1)} out of 5 · {listing.review_summary.count} {listing.review_summary.count === 1 ? 'review' : 'reviews'}</p>}
        <div className="mt-4 flex flex-wrap gap-4 text-sm text-white/90"><span className="flex items-center gap-1.5"><MapPin size={15}/>{listing.address}</span><span className="flex items-center gap-1.5"><Clock3 size={15}/>{hours}</span></div>
      </div>
    </section>

    <nav id="listing-sections" className="sticky top-16 z-20 scroll-mt-16 -mx-4 mt-4 overflow-x-auto bg-brown-50/95 px-4 py-3 backdrop-blur" aria-label="Listing sections"><div className="flex min-w-max gap-2">{tabs.slice(0, isFestival ? tabs.length : -1).map((name, index) => <button type="button" key={name} onClick={() => selectTab(index)} aria-pressed={tab === index} className={`btn !rounded-full !py-2 ${tab === index ? 'bg-brown-900 text-white' : 'border border-brown-200 bg-white text-brown-800'}`}><PublicText>{name}</PublicText></button>)}</div></nav>

    <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        {tab === 0 && <>
          <section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>About</PublicText></h2><p className="mt-2 leading-7 text-brown-700">{listing.description_en || listing.short_description_en || <PublicText>Information will be published after verification.</PublicText>}</p></section>
          {listing.service_profile && <section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>Service provider</PublicText></h2><dl className="mt-3 grid gap-4 sm:grid-cols-2"><Fact label="Profession" value={listing.service_profile.profession}/><Fact label="Experience (years)" value={listing.service_profile.experience_years}/><Fact label="Qualifications" value={listing.service_profile.qualifications}/><Fact label="Languages" value={listing.service_profile.languages?.join(', ')}/></dl><h3 className="mt-5 font-semibold"><PublicText>Services offered</PublicText></h3>{listing.service_offerings?.map(row => <div className="mt-3 border-t pt-3" key={row.name_en}><b>{row.name_en}</b><p>{row.description_en}</p><p className="text-sm text-brown-500">{row.indicative_price_text} · {row.duration_text} · {row.availability_text}</p></div>)}<p className="mt-4 text-sm text-brown-500"><PublicText>Contact the provider with an enquiry for availability.</PublicText></p></section>}
          {listing.festival_profile && <section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>Festival details</PublicText></h2><dl className="mt-3 grid gap-4 sm:grid-cols-2"><Fact label="Organiser" value={listing.festival_profile.organiser}/><Fact label="Venue" value={listing.festival_profile.venue}/><Fact label="Starts" value={listing.festival_profile.start_date}/><Fact label="Ends" value={listing.festival_profile.end_date}/></dl><h3 className="mt-5 font-semibold"><PublicText>Programme</PublicText></h3>{listing.programmes?.map((row, index) => <p key={index} className="mt-3 border-t pt-3">{row.date} {row.start_time} · {row.name_en} {row.performer}</p>)}</section>}
          <section className="card p-5"><h2 className="font-semibold"><PublicText>Basic details</PublicText></h2><dl className="mt-4 grid gap-5 sm:grid-cols-2"><Fact label="Name (English)" value={listing.original_name_en ?? listing.name_en}/><Fact label="Name (Malayalam)" value={listing.name_ml}/><Fact label={`${listingLabel} code`} value={listing.code}/><Fact label="Category" value={listing.category?.name_en}/><Fact label="Main deity" value={profile.main_deity || listing.main_deity}/><Fact label="District" value={listing.district?.name_en}/><Fact label="Opening hours" value={hours}/><Fact label="Pincode" value={listing.pincode}/></dl></section>
          {(listing.speciality || listing.guidelines) && <section className="grid gap-4 sm:grid-cols-2">{listing.speciality && <div className="card p-5"><h3 className="font-semibold"><PublicText>Speciality</PublicText></h3><p className="mt-2 text-sm leading-6 text-brown-700">{listing.speciality}</p></div>}{listing.guidelines && <div className="card p-5"><h3 className="font-semibold"><PublicText>Visitor guidelines</PublicText></h3><p className="mt-2 text-sm leading-6 text-brown-700">{listing.guidelines}</p></div>}</section>}
          <section className={`grid gap-6 ${showNearby ? 'sm:grid-cols-2' : ''}`}><div className="card p-5"><h3 className="font-semibold"><PublicText>Deities</PublicText></h3><div className="mt-3 flex flex-wrap gap-2">{(profile.main_deity || listing.main_deity) && !(listing.deities || []).some(deity => deity.is_primary || deity.name_en === (profile.main_deity || listing.main_deity)) && <span className="pill bg-saffron-50 text-saffron-700">{profile.main_deity || listing.main_deity} ? main</span>}{(listing.deities || []).map(deity => <span key={deity.code} className={`pill ${deity.is_primary ? 'bg-saffron-50 text-saffron-700' : 'bg-brown-100 text-brown-700'}`}>{deity.name_en}{deity.is_primary ? ' · main' : ''}</span>)}</div></div>{showNearby && <div className="card p-5"><h3 className="font-semibold"><PublicText>Nearby places</PublicText></h3>{listing.nearby_places?.length ? <ul className="mt-3 space-y-2 text-sm">{listing.nearby_places.map(place => <li key={place.name_en} className="flex gap-2"><MapPin size={14} className="mt-1 shrink-0 text-saffron-600"/><span>{place.name_en}{place.distance_km != null ? ` · ${place.distance_km} km` : ''}</span></li>)}</ul> : <p className="mt-2 text-sm text-brown-500"><PublicText>Nearby places have not been published.</PublicText></p>}</div>}</section>
          <Gallery images={gallery} listingName={listing.name_en}/>
        </>}

        {tab === 1 && <section className="card space-y-6 p-5"><div><h2 className="text-xl font-semibold"><PublicText>Story and significance</PublicText></h2><p className="mt-2 leading-7 text-brown-700">{listing.description_en || <PublicText>No story has been published.</PublicText>}</p></div><div><h3 className="font-semibold"><PublicText>History</PublicText></h3><p className="mt-2 leading-7 text-brown-700">{listing.history || <PublicText>No verified history has been published.</PublicText>}</p></div><div><h3 className="font-semibold"><PublicText>Remarks</PublicText></h3><p className="mt-2 leading-7 text-brown-700">{listing.remarks || <PublicText>No additional remarks.</PublicText>}</p></div>{profile.management && <p className="flex items-center gap-2 rounded-xl bg-brown-50 p-3 text-sm"><Landmark size={16}/><PublicText>Managed by</PublicText> <b>{profile.management}</b></p>}{profile.chief_priest && <p className="flex items-center gap-2 rounded-xl bg-brown-50 p-3 text-sm"><UserRound size={16}/><PublicText>Chief priest</PublicText> <b>{profile.chief_priest}</b></p>}</section>}

        {tab === 2 && <><section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>Contact and directions</PublicText></h2><p className="mt-2 text-brown-700">{listing.address}</p><div className="mt-4 flex flex-wrap gap-2"><a className="btn-g" href={mapsSearch} target="_blank" rel="noreferrer"><MapPin size={16}/><PublicText>Open in Maps</PublicText></a>{listing.website && <a className="btn-g" href={listing.website} target="_blank" rel="noreferrer"><ExternalLink size={16}/><PublicText>Official website</PublicText></a>}<button type="button" onClick={share} className="btn-g"><Share2 size={16}/><PublicText>Share</PublicText></button></div><iframe title={`Map of ${listing.name_en}`} loading="lazy" referrerPolicy="no-referrer" src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`} className="mt-5 h-72 w-full rounded-xl border-0"/></section><EnquiryForm listing={listing}/></>}

        {tab === 3 && <section className="card p-5"><div className="flex items-center gap-2"><Gift size={19} className="text-saffron-600"/><h2 className="text-xl font-semibold"><PublicText>Donation purposes</PublicText></h2></div>{listing.donation_purposes?.length ? <div className="mt-4 space-y-3">{listing.donation_purposes.map(purpose => <div key={purpose.uuid} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brown-100 p-4"><div><b>{purpose.name_en}</b><p className="text-sm text-brown-500">{purpose.description_en || <PublicText>Official payment receipt.</PublicText>}</p></div>{canDonate ? <Link className="btn-p" href={`/donate/${listing.slug}?purpose=${purpose.uuid}`}><PublicText>Donate</PublicText></Link> : <span className="pill bg-brown-100 text-brown-600"><PublicText>Currently unavailable</PublicText></span>}</div>)}</div> : <p className="mt-3 text-brown-500"><PublicText>Donation details are currently unavailable for this listing.</PublicText></p>}</section>}

        {tab === 4 && <><section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>Poojas</PublicText></h2>{listing.poojas?.length ? <div className="mt-4 space-y-3">{listing.poojas.map(pooja => <div key={pooja.uuid} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brown-100 p-4"><div><div className="flex flex-wrap items-center gap-2"><b>{pooja.name_en}</b>{pooja.is_live && <span className="pill bg-red-50 text-red-700"><PublicText>Live today</PublicText></span>}</div>{pooja.name_ml && (!pooja.original_name_en || pooja.name_ml !== pooja.name_en) && <p className="ml text-sm text-brown-500">{pooja.name_ml}</p>}<p className="mt-1 text-sm text-brown-500">{pooja.start_time ? <PublicText values={{ time: pooja.start_time }}>{'Starts {time}'}</PublicText> : <PublicText>Time published during booking</PublicText>} · <PublicText values={{ hours: pooja.lead_time_hours }}>{'Book {hours} hours ahead'}</PublicText></p></div><div className="text-right"><b className="text-lg">₹{pooja.price}</b>{pooja.booking_mode === 'online' && listing.booking_enabled ? <Link className="btn-p ml-3" href={`/book/${listing.slug}?pooja=${pooja.uuid}`}><PublicText>Book</PublicText></Link> : <p className="text-xs text-brown-500"><PublicText>Display only</PublicText></p>}</div></div>)}</div> : <p className="mt-3 text-brown-500"><PublicText>Online poojas are not currently published for this listing.</PublicText></p>}</section>{listing.events?.length > 0 && <section className="card p-5"><h2 className="text-xl font-semibold"><PublicText>Events and special poojas</PublicText></h2><div className="mt-4 space-y-3">{listing.events.map(event => <div key={event.uuid} className="rounded-xl border border-brown-100 p-4"><b>{event.name_en}</b><p className="text-sm text-brown-500">{event.registration_mode === 'paid_booking' ? <PublicText values={{ price: event.price }}>{'Priced special pooja · ₹{price}'}</PublicText> : <PublicText>Free registration</PublicText>}</p>{event.occurrences?.map(occurrence => <p key={occurrence.uuid} className="mt-2 flex items-center gap-2 text-sm"><CalendarDays size={15}/>{occurrence.date} · {occurrence.start_time}</p>)}</div>)}</div></section>}</>}
        {isFestival && tab === 5 && <FestivalSponsorship key={listing.uuid} listing={listing}/>}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-36 lg:self-start">
        {isFestival && tab !== 5 && <button type="button" className="btn-g w-full" onClick={() => selectTab(5)}><PublicText>Sponsor a Festival Programme</PublicText></button>}
        <div className="card space-y-2 p-5">{canBook ? <Link className="btn-p w-full" href={`/book/${listing.slug}`}><PublicText>Book pooja</PublicText></Link> : <span className="btn-s w-full cursor-not-allowed"><PublicText>Booking currently unavailable</PublicText></span>}{canDonate ? <Link className="btn-g w-full" href={`/donate/${listing.slug}`}><PublicText>Donate</PublicText></Link> : <span className="btn-g w-full cursor-not-allowed opacity-60"><PublicText>Donations unavailable</PublicText></span>}<Link className="btn-wa w-full" href="/whatsapp"><MessageCircle size={16}/><PublicText>Ask on WhatsApp</PublicText></Link><p className="pt-2 text-xs text-brown-500"><PublicText>TempleAddress convenience fee is ₹0. Razorpay may show its processing charge inside checkout.</PublicText></p></div>
        {listing.listing_type === 'service' && <AppointmentPanel listing={listing}/>}
        <ContactPanel listing={listing}/>
        <Suspense fallback={null}><SponsorPanel listing={listing}/></Suspense>
        <div className="card p-5"><h3 className="font-semibold"><PublicText>Quick info</PublicText></h3><dl className="mt-4 grid gap-4"><Fact label={`${listingLabel} code`} value={listing.code}/><Fact label="Main deity" value={profile.main_deity || listing.main_deity}/><Fact label="Location" value={listing.district?.name_en}/><Fact label="Opening" value={hours}/></dl></div>
        <div className="card p-5"><div className="flex items-center gap-2"><BarChart3 size={17}/><h3 className="font-semibold"><PublicText>Listing activity</PublicText></h3></div><div className="mt-3 grid grid-cols-2 gap-2"><Metric label="Views" value={listing.analytics?.views}/><Metric label="Shares" value={listing.analytics?.shares}/><Metric label="Contacts" value={listing.analytics?.contact_reveals}/><Metric label="Enquiries" value={listing.analytics?.enquiries}/></div></div>
        <div className="card p-5 text-center"><div className="mx-auto w-fit rounded-xl border-4 border-brown-900 bg-white p-2"><QRCodeSVG value={pageUrl} size={112}/></div><p className="mt-3 text-sm font-semibold">{listingLabel} QR code</p><p className="text-xs text-brown-500"><PublicText>Scan to open this verified page.</PublicText></p></div>
        <ClaimPanel listing={listing}/>
      </aside>
    </div>
    <MobileOfferButton actions={offerActions}/>
  </main></PublicShell>
}
