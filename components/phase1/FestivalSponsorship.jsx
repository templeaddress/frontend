'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { clientApi, requireAuth } from '@/lib/client-api'
import { newKey, rupees, sponsorshipAmount } from '@/lib/committee-api'

export default function FestivalSponsorship({ listing }) {
  const router = useRouter()
  const base = `committee/public/committees/${listing.uuid}`
  const [items, setItems] = useState([])
  const [day, setDay] = useState('')
  const [selected, setSelected] = useState(null)
  const [share, setShare] = useState(100)
  const [attempt, setAttempt] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reservation, setReservation] = useState(null)
  const pledgeAmount = selected ? sponsorshipAmount(selected.price, share) : 0
  useEffect(() => {
    let active = true
    clientApi(`${base}/sponsorships`, { auth: false }).then(data => {
      if (active) setItems(data.items)
    }, () => {})
    return () => { active = false }
  }, [base])

  async function sponsor(event) {
    event.preventDefault()
    if (!requireAuth(router, `${window.location.pathname}${window.location.search}#festival-sponsorship`)) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!values.sponsor_phone) delete values.sponsor_phone
    const body = { ...values, item_uuid: selected.uuid, share_percent: share, amount: pledgeAmount.toFixed(2) }
    const fingerprint = JSON.stringify(body)
    const key = attempt?.fingerprint === fingerprint ? attempt.key : newKey()
    setAttempt({ fingerprint, key })
    setBusy(true)
    setError('')
    try {
      const result = await clientApi(`${base}/pledges`, { method: 'POST', body, headers: { 'Idempotency-Key': key } })
      setReservation({ url: `/pay/${encodeURIComponent(result.pay_token)}`, expires: result.hold_expires_at })
      clientApi(`${base}/sponsorships`, { auth: false }).then(data => setItems(data.items), () => {})
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  if (!items.length) return null
  const days = [...new Set(items.map(item => item.event_date).filter(Boolean))].sort()
  const visible = day ? items.filter(item => item.event_date === day) : items
  return <section id="festival-sponsorship" className="card space-y-4 p-5">
    <h2 className="text-xl font-semibold">Support this festival</h2>
    {days.length > 0 && <label className="block">Festival day<select className="input" value={day} onChange={event => { setDay(event.target.value); setSelected(null); setReservation(null) }} disabled={busy}>
      <option value="">All days</option>{days.map(date => <option key={date}>{date}</option>)}
    </select></label>}
    <ul className="divide-y">{visible.map(item => <li key={item.uuid} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div><p className="font-semibold">{item.name_en}</p>{item.name_ml && <p lang="ml">{item.name_ml}</p>}
        <p className="text-sm">{[item.event_date, item.time_text, item.price == null ? 'Contact the committee for pricing' : rupees(item.price)].filter(Boolean).join(' · ')}</p>
      </div>
      {item.sold_out ? <span className="text-sm">Fully sponsored</span> : item.price != null && <button className="btn-g" disabled={busy} onClick={() => {
        setSelected(item); setShare(item.free_full ? 100 : 50); setAttempt(null); setReservation(null); setError('')
      }}>Sponsor {item.name_en}</button>}
    </li>)}</ul>
    {selected && (reservation ? <div className="space-y-2" role="status">
      <p>{reservation.expires
        ? <>Reserved until <time dateTime={reservation.expires}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(reservation.expires))}</time> IST (about 60 minutes).</>
        : 'Reserved for 60 minutes.'} Pay before then or the slot is released.</p>
      <a className="btn-p" href={reservation.url}>Open pay link</a>
    </div> :
      <form key={selected.uuid} onSubmit={sponsor} aria-label="Festival sponsorship" className="grid gap-3 border-t pt-4">
        <h3 className="font-semibold">{selected.name_en}</h3>
        <label>Public sponsor name<input className="input" name="sponsor_name" maxLength={160} required/></label>
        <label>Mobile number for the receipt<input className="input" name="sponsor_phone" type="tel" pattern="\+?[0-9]{10,15}"/></label>
        <label>Sponsorship share<select className="input" value={share} onChange={event => setShare(Number(event.target.value))}>
          {selected.free_full > 0 && <option value={100}>Full share</option>}
          {selected.free_half > 0 && <option value={50}>Half share</option>}
        </select></label>
        <button className="btn-p justify-self-start" disabled={busy}>{busy ? 'Reserving…' : `Reserve for ${rupees(pledgeAmount)}`}</button>
        {error && <p role="alert" className="text-red-800">{error}</p>}
      </form>)}
  </section>
}
