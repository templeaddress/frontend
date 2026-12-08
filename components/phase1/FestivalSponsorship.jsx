'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import PublicText, { useContentLanguage } from '@/components/PublicText'
import { clientApi, readAuth, saveAuth } from '@/lib/client-api'
import { newKey, normalizeCommitteePhone, rupees, sponsorshipAmount } from '@/lib/committee-api'
import Phase1Login from './Auth'

function programmeDate(value, locale) {
  if (!value) return null
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`))
}

function programmeName(item, malayalam) {
  return malayalam ? item.name_ml || item.name_en : item.name_en || item.name_ml
}

function ProgrammeDialog({ item, listing, base, initialShare, onClose, onAvailabilityChanged, locale, malayalam }) {
  const dialog = useRef(null)
  const attempt = useRef(null)
  const working = useRef(false)
  const titleId = useId()
  const shares = [item.free_full > 0 && 100, item.free_half > 0 && 50].filter(Boolean)
  const [share, setShare] = useState(shares.includes(initialShare) ? initialShare : shares[0])
  const [state, setState] = useState({ busy: false, error: '', reservation: null })
  const [phoneCheck, setPhoneCheck] = useState(null)
  const [signingIn, setSigningIn] = useState(false)
  const finishSignIn = useCallback(() => setSigningIn(false), [])
  const amount = share === 50 ? item.half_price ?? sponsorshipAmount(item.price, 50) : item.full_price ?? item.price

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  async function reserve(event) {
    event.preventDefault()
    if (working.current) return
    const fields = new FormData(event.currentTarget)
    const body = {
      item_uuid: item.uuid, share_percent: share, sponsor_name: fields.get('sponsor_name').trim(),
      sponsor_phone: fields.get('sponsor_phone').trim(), publish_sponsor_name: fields.has('publish_sponsor_name'),
    }
    const fingerprint = JSON.stringify(body)
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: newKey() }
    working.current = true
    setState({ busy: true, error: '', reservation: null })
    try {
      if (body.sponsor_phone) body.sponsor_phone = normalizeCommitteePhone(body.sponsor_phone)
      const auth = readAuth()
      if (!auth?.access) {
        if (!body.sponsor_phone) throw new Error('Enter your mobile number to receive a verification code.')
        if (phoneCheck?.guest && phoneCheck.challenge) {
          const session = await clientApi('auth/otp/verify', { method: 'POST', auth: false, body: {
            identifier: body.sponsor_phone, challenge_uuid: phoneCheck.challenge, otp: fields.get('otp'),
            profile: { name: body.sponsor_name },
          } })
          saveAuth(session)
          setPhoneCheck(null)
        } else {
          const challenge = await clientApi('auth/otp/request', { method: 'POST', auth: false, body: {
            identifier: body.sponsor_phone, context: 'programme_sponsorship',
          } })
          if (challenge.recaptcha_required || challenge.staff_login_required || challenge.password_required) {
            setSigningIn(body.sponsor_phone)
          } else if (challenge.otp_sent && challenge.challenge_uuid) {
            setPhoneCheck({ guest: true, challenge: challenge.challenge_uuid, destination: challenge.destination, debugCode: challenge.debug_otp })
          } else {
            throw new Error('Could not send a verification code. Try again.')
          }
          setState({ busy: false, error: '', reservation: null })
          return
        }
      }
      let proof = phoneCheck?.proof
      const needsSponsorOtp = auth?.access && body.sponsor_phone && body.sponsor_phone !== auth.user?.mobile_e164
      if (!phoneCheck?.guest && !proof && (phoneCheck || needsSponsorOtp)) {
        const verification = await clientApi(`${base}/sponsor-phone-otp`, {
          method: 'POST',
          body: {
            sponsor_phone: body.sponsor_phone,
            ...(phoneCheck?.challenge ? { challenge_uuid: phoneCheck.challenge, otp: fields.get('otp') } : {}),
          },
        })
        if (!verification.phone_proof) {
          setPhoneCheck({ challenge: verification.challenge_uuid, destination: verification.destination, debugCode: verification.debug_otp })
          setState({ busy: false, error: '', reservation: null })
          return
        }
        proof = verification.phone_proof
        setPhoneCheck({ proof })
      }
      const result = await clientApi(`${base}/programme-reservations`, {
        method: 'POST', body: { ...body, ...(proof ? { phone_proof: proof } : {}) },
        headers: { 'Idempotency-Key': attempt.current.key },
      })
      setState({ busy: false, error: '', reservation: result })
      onAvailabilityChanged()
      window.location.assign(`/pay/${encodeURIComponent(result.pay_token)}`)
    } catch (error) {
      if (error.fields?.sponsor_phone) setPhoneCheck({})
      const detail = Object.values(error.fields || {}).flat().find(value => typeof value === 'string')
      setState({ busy: false, error: detail || error.message || 'Could not reserve this programme.', reservation: null })
      onAvailabilityChanged()
    } finally {
      working.current = false
    }
  }

  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    if (!working.current) onClose()
  }} className="m-auto max-h-[90dvh] w-11/12 max-w-lg overflow-y-auto rounded-2xl border border-brown-100 bg-white p-6 shadow-soft backdrop:bg-brown-900/60">
    <div className="flex items-start justify-between gap-4">
      <h3 id={titleId} className="font-display text-2xl font-semibold">{programmeName(item, malayalam)}</h3>
      <button type="button" className="btn-g !px-3 !py-1.5" disabled={state.busy} onClick={onClose}><PublicText>Close</PublicText></button>
    </div>
    <p className="mt-2 text-sm text-brown-600">{[programmeDate(item.event_date, locale), item.time_text].filter(Boolean).join(' · ')}</p>
    {state.reservation ? <div className="mt-5 space-y-3" role="status">
      <p><PublicText>Your share is reserved until</PublicText> {new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
      }).format(new Date(state.reservation.hold_expires_at))} IST.</p>
      <a className="btn-p" href={`/pay/${encodeURIComponent(state.reservation.pay_token)}`}><PublicText>Continue to committee payment</PublicText></a>
    </div> : <><form hidden={Boolean(signingIn)} onSubmit={reserve} className="mt-5 space-y-4">
      <fieldset disabled={state.busy} className="space-y-4">
        <label className="block"><PublicText>Sponsor name</PublicText><input className="input mt-1" name="sponsor_name" maxLength={160} required autoComplete="name"/></label>
        <label className="block"><PublicText>Mobile number for the receipt</PublicText><input className="input mt-1" name="sponsor_phone" type="tel" maxLength={16} autoComplete="tel" onChange={() => setPhoneCheck(null)}/></label>
        {phoneCheck?.challenge && <div className="space-y-2">
          <label className="block">{phoneCheck.debugCode
            ? <><PublicText>Demo verification code</PublicText> <strong className="tabular-nums">{phoneCheck.debugCode}</strong></>
            : <><PublicText>Verification code sent to</PublicText> {phoneCheck.destination}</>}
            <input className="input mt-1" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/>
          </label>
          <button type="button" className="text-sm underline" onClick={() => setPhoneCheck({})}><PublicText>Request a new code</PublicText></button>
        </div>}
        <label className="flex items-start gap-2 text-sm"><input name="publish_sponsor_name" type="checkbox" className="mt-1"/> <span><PublicText>Show my sponsor name on the festival page after payment.</PublicText></span></label>
        <fieldset>
          <legend className="mb-2 font-semibold"><PublicText>Choose a share</PublicText></legend>
          <div className="grid gap-2 sm:grid-cols-2">{shares.map(value => <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 ${share === value ? 'border-saffron-500 bg-saffron-50' : 'border-brown-100'}`}>
            <input type="radio" name="share" checked={share === value} onChange={() => setShare(value)}/>
            <span><PublicText>{value === 100 ? 'Full share' : 'Half share'}</PublicText><b className="block">{rupees(value === 50 ? item.half_price ?? sponsorshipAmount(item.price, 50) : item.full_price ?? item.price)}</b></span>
          </label>)}</div>
        </fieldset>
      </fieldset>
      <p className="text-sm text-brown-600"><PublicText>Programme organised by</PublicText> {listing.name_en}</p>
      {state.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{state.error}</p>}
      <button className="btn-p w-full" disabled={state.busy || !share}>
        {state.busy ? <PublicText>Please wait…</PublicText> : phoneCheck?.challenge ? <PublicText>Verify and reserve</PublicText> :
          phoneCheck && !phoneCheck.proof ? <PublicText>Send verification code</PublicText> : <><PublicText>Reserve share</PublicText> · {rupees(amount)}</>}
      </button>
    </form>{signingIn && <div className="mt-4">
      <Phase1Login onSignedIn={finishSignIn} initialPhone={signingIn}/>
      <button type="button" className="btn-g mt-3" onClick={() => setSigningIn(false)}><PublicText>Back to reservation</PublicText></button>
    </div>}</>}
  </dialog>
}

export default function FestivalSponsorship({ listing }) {
  const base = `committee/public/committees/${listing.uuid}`
  const language = useContentLanguage()
  const malayalam = language === 'ml'
  const locale = malayalam ? 'ml-IN' : 'en-IN'
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [day, setDay] = useState('')
  const [selected, setSelected] = useState(null)
  const request = useRef(0)
  const initialSelection = useRef(true)

  const load = useCallback(async () => {
    const version = ++request.current
    try {
      const result = await clientApi(`${base}/programme-sponsorships`, { auth: false })
      if (version !== request.current) return
      setData(result)
      setLoadError('')
      if (initialSelection.current) {
        initialSelection.current = false
        const params = new URLSearchParams(window.location.search)
        const item = result.items.find(row => row.uuid === params.get('programme') && row.price != null && !row.sold_out)
        if (item && result.online_payment_available) {
          setDay(item.event_date || '')
          setSelected({ item, share: Number(params.get('share')) })
        }
      }
    } catch (error) {
      if (version === request.current) setLoadError(error.message || 'Could not load programme sponsorships.')
    }
  }, [base])

  useEffect(() => {
    load()
    return () => { request.current++ }
  }, [load])

  function close() {
    setSelected(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('programme')
    url.searchParams.delete('share')
    window.history.replaceState(null, '', url)
  }

  const items = data?.items || []
  const days = [...new Set(items.map(item => item.event_date).filter(Boolean))].sort()
  const visible = day ? items.filter(item => item.event_date === day) : items
  const groups = [...new Set(visible.map(item => item.event_date || ''))]

  return <section id="festival-sponsorship" className="space-y-5 scroll-mt-36">
    <header className="card p-5 sm:p-6">
      <h2 className="font-display text-2xl font-semibold"><PublicText>Programme Sponsorships</PublicText></h2>
      {data?.event_book && <p className="mt-1 text-sm text-brown-600">{malayalam ? data.event_book.name_ml || data.event_book.name : data.event_book.name}</p>}
      <p className="mt-2 text-sm text-brown-700"><PublicText>Choose a programme and reserve an available share for the festival committee.</PublicText></p>
      {days.length > 0 && <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Festival days">
        <button className={day ? 'btn-g' : 'btn-p'} type="button" aria-pressed={!day} onClick={() => setDay('')}><PublicText>All days</PublicText></button>
        {days.map(value => <button key={value} className={day === value ? 'btn-p' : 'btn-g'} type="button" aria-pressed={day === value} onClick={() => setDay(value)}>
          {programmeDate(value, locale)}
        </button>)}
      </div>}
    </header>
    {loadError ? <div role="alert" className="card p-5"><p>{loadError}</p><button type="button" className="btn-g mt-2" onClick={load}><PublicText>Try again</PublicText></button></div> :
      !data ? <p role="status"><PublicText>Loading programme sponsorships…</PublicText></p> :
      !items.length ? <p className="card p-5"><PublicText>The committee has not published any programme sponsorships yet.</PublicText></p> : null}
    {items.length > 0 && !data.online_payment_available && <p className="card p-4 text-sm"><PublicText>Contact the festival committee to sponsor a programme.</PublicText></p>}
    {groups.map(date => <section key={date} className="space-y-3">
      <h3 className="px-1 text-lg font-semibold">{date ? programmeDate(date, locale) : <PublicText>Other programmes</PublicText>}</h3>
      {visible.filter(item => (item.event_date || '') === date).map(item => {
        const paid = item.sponsored_half_units || 0
        const reserved = item.reserved_half_units || 0
        const name = programmeName(item, malayalam)
        const alternate = malayalam ? item.name_en : item.name_ml
        const fullySponsored = paid === item.total_units * 2
        return <article key={item.uuid} className="card border-l-4 border-l-saffron-400 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              {item.time_text && <p className="mb-1 text-sm font-semibold text-saffron-800">{item.time_text}</p>}
              <h4 className="font-display text-xl font-semibold">{name}</h4>
              {alternate && alternate !== name && <p lang={malayalam ? 'en' : 'ml'} className="text-sm text-brown-600">{alternate}</p>}
            </div>
            {item.price != null && <div className="text-sm text-brown-700">
              <p><PublicText>Full share</PublicText> · <b>{rupees(item.full_price ?? item.price)}</b></p>
              {item.allow_half && <p><PublicText>Half share</PublicText> · <b>{rupees(item.half_price ?? sponsorshipAmount(item.price, 50))}</b></p>}
            </div>}
          </div>
          {item.sponsors?.length > 0 && <p className="mt-3 text-sm text-brown-700"><PublicText>Sponsored by</PublicText> {item.sponsors.map(row => row.name).join(', ')}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brown-100 pt-3">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-brown-700">
              {fullySponsored ? <span><PublicText>Fully sponsored</PublicText></span> : <>
                {item.free_full > 0 && <span>{item.free_full} <PublicText>full shares available</PublicText></span>}
                {item.free_half > 0 && <span>{item.free_full > 0 && <><PublicText>or</PublicText> </>}{item.free_half} <PublicText>half shares available</PublicText></span>}
                {paid > 0 && <span>{paid / 2} <PublicText>shares sponsored</PublicText></span>}
                {reserved > 0 && <span>{reserved / 2} <PublicText>shares reserved</PublicText></span>}
                {item.sold_out && <span><PublicText>No shares currently available</PublicText></span>}
              </>}
            </div>
            {item.price == null ? <span className="text-sm"><PublicText>Contact committee for price</PublicText></span> :
              !item.sold_out && data.online_payment_available && <button className="btn-p" type="button" aria-label={`Sponsor ${name}`}
                onClick={() => setSelected({ item, share: item.free_full ? 100 : 50 })}><PublicText>Sponsor this programme</PublicText></button>}
          </div>
        </article>
      })}
    </section>)}
    {selected && <ProgrammeDialog key={selected.item.uuid} item={selected.item} listing={listing} base={base} locale={locale}
      malayalam={malayalam} initialShare={selected.share} onClose={close} onAvailabilityChanged={load}/>}
  </section>
}
