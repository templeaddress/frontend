'use client'

// Festival committee field app: Malayalam-first, large touch targets, one-handed use, safe retries on weak networks.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { CalendarDays, HandCoins, LogOut, Package, ReceiptText, Wallet } from 'lucide-react'
import { API_ORIGIN } from '@/lib/api'
import { amountAfterHeadChange, clearCommitteeSession, clearFieldAttempt, committeeApi, fixedHeadAmount, headLabel, normalizeCommitteePhone, readCommitteeSession, rupees, saveCommitteeSession, submitField } from '@/lib/committee-api'

const T = {
  title: ['ഫീൽഡ് കളക്ഷൻ', 'Field collection'],
  mobile: ['മൊബൈൽ നമ്പർ', 'Mobile number'],
  sendOtp: ['OTP അയയ്ക്കുക', 'Send OTP'],
  otp: ['OTP നൽകുക', 'Enter OTP'],
  verify: ['ലോഗിൻ ചെയ്യുക', 'Sign in'],
  book: ['കണക്ക് പുസ്തകം', 'Book'],
  collect: ['സംഭാവന', 'Collection'],
  handover: ['പണം ഏൽപ്പിക്കൽ', 'Hand over cash'],
  mine: ['എന്റെ കണക്ക്', 'My cash'],
  materials: ['സാധനങ്ങൾ', 'Materials'],
  sponsorship: ['പരിപാടി സ്പോൺസർഷിപ്പ്', 'Programme sponsorship'],
  material: ['സാധനം', 'Material'],
  quantity: ['അളവ്', 'Quantity'],
  item: ['പരിപാടി / പരസ്യം', 'Programme or advertisement'],
  share: ['വിഹിതം', 'Share'],
  sponsor: ['സ്പോൺസറുടെ പേര്', 'Sponsor name'],
  head: ['ഇനം', 'Item'],
  amount: ['തുക', 'Amount'],
  tokenBook: ['ടോക്കൺ ബുക്ക്', 'Token book'],
  receipt: ['രസീത് നമ്പർ', 'Receipt no.'],
  donor: ['ഭക്തന്റെ പേര്', 'Donor name'],
  phone: ['ഫോൺ', 'Phone'],
  mode: ['പണമടവ്', 'Paid by'],
  save: ['സേവ് ചെയ്യുക', 'Save'],
  saved: ['സേവ് ചെയ്തു', 'Saved'],
  start: ['ആദ്യ രസീത്', 'First receipt'],
  end: ['അവസാന രസീത്', 'Last receipt'],
  bookTotal: ['ബുക്ക് പ്രകാരം ആകെ', 'Total as per book'],
  cash: ['കൈമാറിയ പണം', 'Cash handed over'],
  bank: ['ബാങ്കിൽ അടച്ചത്', 'Deposited in bank'],
  bankRef: ['ബാങ്ക് റഫറൻസ് / UTR', 'Bank reference / UTR'],
  closeBook: ['ടോക്കൺ ബുക്ക് പൂർത്തിയായി', 'Token book finished'],
  pending: ['കൈവശമുള്ള പണം', 'Cash with you'],
  logout: ['ലോഗ്ഔട്ട്', 'Log out'],
  confirmLogout: 'ലോഗ്ഔട്ട് ചെയ്യട്ടെ? · Log out of field collection?',
}
const L = ({ k, onDark = false }) => <span className="block leading-snug"><span className="block text-base font-semibold" lang="ml">{T[k][0]}</span><span lang="en" className={`block text-sm font-normal ${onDark ? 'text-white/90' : 'text-stone-600'}`}>{T[k][1]}</span></span>

const input = 'mt-2 h-14 w-full rounded-xl border-2 border-stone-300 bg-white px-4 text-lg text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-4 focus:ring-orange-600/20'
const button = 'flex min-h-14 w-full items-center justify-center rounded-xl bg-orange-700 px-4 py-3 text-lg font-semibold shadow-sm active:bg-orange-800 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800 disabled:bg-stone-400'
const card = 'space-y-5 rounded-2xl bg-white p-4 shadow-sm'

function Field({ k, children }) {
  return <label className="block text-stone-800"><L k={k}/>{children}</label>
}

function fieldScope(context, bookUuid, operation) {
  return `${context.member?.uuid || readCommitteeSession()?.member?.uuid}:${bookUuid}:${operation}`
}

function FieldSaveError({ error, scope, onAbandon }) {
  if (!error) return null
  return <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
    <p>{error}</p>
    {error.startsWith('An earlier save is unconfirmed.') && <button type="button" className="mt-2 underline" onClick={() => {
      clearFieldAttempt(scope)
      onAbandon()
    }}>Discard pending save</button>}
  </div>
}

function Login({ onDone, identity }) {
  const [mobile, setMobile] = useState('')
  const [challenge, setChallenge] = useState(null)
  const [otp, setOtp] = useState('')
  const [choices, setChoices] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resendSeconds, setResendSeconds] = useState(0)
  let e164 = ''
  try { e164 = normalizeCommitteePhone(mobile) } catch { /* keep the request disabled for invalid numbers */ }
  const waiting = resendSeconds > 0
  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => setResendSeconds(seconds => Math.max(0, seconds - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [waiting])
  const run = async (task) => { setBusy(true); setError(''); try { await task() } catch (err) { setError(err.message) } finally { setBusy(false) } }
  const requestCode = () => run(async () => {
    const next = await committeeApi('auth/otp/request', { method: 'POST', session: null, body: { mobile_e164: e164 } })
    setChallenge(next)
    setOtp('')
    setResendSeconds(30)
  })
  const finish = (data) => {
    if (data.choose_committee) { setChoices(data); return }
    saveCommitteeSession({ token: data.token, member: data.member, committee: data.committee, expires_at: data.expires_at })
    onDone()
  }
  const device = typeof navigator === 'undefined' ? '' : navigator.userAgent.slice(0, 70)
  if (choices) return <div className="space-y-3">{choices.choose_committee.map(row => (
    <button key={row.listing_uuid} className={button} disabled={busy} onClick={() => run(async () => finish(await committeeApi('auth/otp/verify', { method: 'POST', session: null, body: { mobile_e164: e164, pick_token: choices.pick_token, listing_uuid: row.listing_uuid, device_label: device } })))}>
      {row.name_ml || row.name_en} · {row.role}
    </button>))}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    <button type="button" className="min-h-11 px-2 underline" disabled={busy} onClick={() => { setChoices(null); setChallenge(null); setOtp(''); setError('') }}>Start again</button>
  </div>
  return <div className="space-y-4">
    {!challenge ? <>
      <Field k="mobile"><input className={input} inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} placeholder="9876543210"/></Field>
      <button className={button} disabled={busy || !e164} onClick={requestCode}><L k="sendOtp" onDark/></button>
      <CommitteeLogo identity={identity} className="mx-auto mt-6 max-h-56 w-auto max-w-full object-contain"/>
    </> : <>
      <p role="status" lang="en" className="text-sm text-stone-700">{challenge.debug_otp
        ? <>Local test OTP for {challenge.destination}: <strong>{challenge.debug_otp}</strong></>
        : <>If {challenge.destination} is registered with a committee, a code has been sent.</>}</p>
      <Field k="otp"><input className={`${input} tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}/></Field>
      <button className={button} disabled={busy || otp.length !== 6} onClick={() => run(async () => finish(await committeeApi('auth/otp/verify', { method: 'POST', session: null, body: { mobile_e164: e164, challenge_uuid: challenge.challenge_uuid, otp, device_label: device } })))}><L k="verify" onDark/></button>
      <div className="flex flex-wrap justify-between gap-2 text-sm" lang="en">
        <button type="button" className="min-h-11 px-2 underline" disabled={busy} onClick={() => { setChallenge(null); setOtp(''); setError('') }}>Change number</button>
        <button type="button" className="min-h-11 px-2 underline disabled:text-stone-600" disabled={busy || waiting} onClick={requestCode}>{waiting ? `Resend code in ${resendSeconds}s` : 'Resend code'}</button>
      </div>
    </>}
    {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
  </div>
}

// The committee's receipt logo uploaded by the vendor; renders nothing when there is none or it fails to load.
function CommitteeLogo({ identity, className }) {
  const [failed, setFailed] = useState(false)
  if (!identity?.logo_id || failed) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${API_ORIGIN}/receipt-logos/${identity.logo_id}`} alt={identity.name_en || 'Committee logo'} className={className} onError={() => setFailed(true)}/>
}

const MODES = [
  { value: 'cash', label: ['പണം', 'Cash'] },
  { value: 'bank', label: ['ബാങ്ക് / ചെക്ക് / UPI', 'Bank / Cheque / UPI'] },
  { value: 'online', label: ['ഓൺലൈൻ', 'Online'] },
  { value: 'later', label: ['പിന്നീട് അടയ്ക്കും', 'Pay later'] },
]
const BANK_KINDS = [['upi', 'UPI'], ['bank', 'Bank transfer'], ['cheque', 'Cheque']]
const CHANNEL_LABEL = { whatsapp: 'WhatsApp', sms: 'SMS' }

// Every save in field entry asks first, so a stray tap never issues a receipt or records cash.
const confirmSave = detail => window.confirm(`സേവ് ചെയ്യട്ടെ? · Save this entry?${detail ? `\n\n${detail}` : ''}`)

function suggestedReceipt(context, code) {
  const row = context.token_books.find(book => book.code === code)
  return row?.next_receipt_no ? String(row.next_receipt_no) : ''
}

function ReceiptResult({ result, bookUuid, onPaid }) {
  const [current, setCurrent] = useState(result)
  const waiting = current.status !== 'paid' && result.online
  useEffect(() => {
    if (!waiting) return undefined
    const timer = setInterval(() => {
      committeeApi(`books/${bookUuid}/field/receipts/${current.invoice_uuid}`).then(data => {
        setCurrent(prev => ({ ...prev, ...data }))
        if (data.status === 'paid') onPaid?.()
      }).catch(() => { /* keep polling on a weak network */ })
    }, 4000)
    return () => clearInterval(timer)
  }, [waiting, bookUuid, current.invoice_uuid, onPaid])
  const sent = current.message_channels?.length ? `Sent to donor by ${current.message_channels.map(name => CHANNEL_LABEL[name] || name).join(' + ')}` : 'No phone, nothing sent'
  const link = `/pay/${current.pay_token}`
  if (current.status === 'paid') return <div role="status" className="space-y-1 rounded-xl bg-green-50 p-4 text-green-900">
    <p className="text-lg font-semibold">✓ രസീത് · Receipt {current.receipt_number || current.number} · {rupees(current.paid)}</p>
    <p className="text-sm">{current.party_name} · {sent}</p>
    <a className="text-sm underline" href={link} target="_blank" rel="noreferrer">View receipt</a>
  </div>
  if (result.online) return <div role="status" className="space-y-3 rounded-xl bg-white p-4 text-center shadow-sm">
    <p className="font-semibold">സ്കാൻ ചെയ്ത് അടയ്ക്കുക · Scan to pay {rupees(current.balance)}</p>
    <div className="flex justify-center"><QRCodeSVG value={current.pay_url} size={220} includeMargin/></div>
    <a className={`${button} block`} href={link} target="_blank" rel="noreferrer">പേയ്‌മെന്റ് സ്ക്രീൻ · Open payment screen</a>
    <p className="text-sm text-stone-600">{current.number} · waiting for payment… · {sent}</p>
  </div>
  return <div role="status" className="space-y-1 rounded-xl bg-amber-50 p-4 text-amber-900">
    <p className="text-lg font-semibold">പ്രൊഫോമ · Proforma invoice {current.number} · {rupees(current.total)}</p>
    <p className="text-sm">{current.party_name} · {sent}</p>
    <a className="text-sm underline" href={link} target="_blank" rel="noreferrer">View proforma</a>
  </div>
}

function CollectionForm({ context, bookUuid, onSaved }) {
  const firstToken = context.token_books[0]
  const [form, setForm] = useState({ token_book_code: firstToken?.code || '', receipt_no: suggestedReceipt(context, firstToken?.code), head_uuid: firstToken?.default_head_uuid || '', amount: '', donor_name: '', donor_phone: '', payment_mode: 'cash', bank_kind: 'upi', reference: '' })
  const [state, setState] = useState({ busy: false, error: '', result: null })
  const allowedHeads = context.token_books.find(row => row.code === form.token_book_code)?.allowed_head_uuids || []
  const heads = allowedHeads.length ? context.heads.filter(row => allowedHeads.includes(row.uuid)) : context.heads
  const fixedAmount = fixedHeadAmount(heads.find(row => row.uuid === form.head_uuid))
  const scope = fieldScope(context, bookUuid, 'collection')
  // Fill the next printed receipt number whenever the field is empty (first load, after a save, after changing token book).
  useEffect(() => {
    setForm(current => current.receipt_no ? current : { ...current, receipt_no: suggestedReceipt(context, current.token_book_code) })
  }, [context])
  const set = (name, value) => setForm(current => {
    const next = { ...current, [name]: value }
    if (name === 'head_uuid') next.amount = amountAfterHeadChange(current.amount, heads.find(row => row.uuid === value))
    if (name === 'token_book_code') {
      next.receipt_no = suggestedReceipt(context, value)
      const book = context.token_books.find(row => row.code === value)
      const allowed = book?.allowed_head_uuids || []
      if (allowed.length && !allowed.includes(next.head_uuid)) next.head_uuid = ''
      if (book?.default_head_uuid && !next.head_uuid) next.head_uuid = book.default_head_uuid
    }
    return next
  })
  const submit = async (event) => {
    event.preventDefault()
    if (!confirmSave(`Receipt ${form.receipt_no || '—'} · ${rupees(fixedAmount || form.amount)}${form.donor_name ? ` · ${form.donor_name}` : ''}`)) return
    setState({ busy: true, error: '', result: null })
    try {
      const mode = form.payment_mode === 'bank' ? form.bank_kind : form.payment_mode
      const body = { token_book_code: form.token_book_code, receipt_no: form.receipt_no, head_uuid: form.head_uuid || null, amount: fixedAmount || form.amount,
        donor_name: form.donor_name, donor_phone: normalizeCommitteePhone(form.donor_phone), payment_mode: mode, reference: form.payment_mode === 'bank' ? form.reference : '' }
      const data = await submitField(scope, `books/${bookUuid}/field/receipts`, body)
      setState({ busy: false, error: '', result: { ...data, online: mode === 'online' } })
      setForm(current => ({ ...current, receipt_no: '', amount: '', donor_name: '', donor_phone: '', reference: '' }))
      onSaved?.()
    } catch (error) {
      setState({ busy: false, error: error.message, result: null })
    }
  }
  const mode = form.payment_mode
  const isUpi = mode === 'bank' && form.bank_kind === 'upi'
  const upiAmount = String(fixedAmount || form.amount).trim()
  const upiUrl = isUpi && context.direct_upi_id && /^\d{1,12}(?:\.\d{1,2})?$/.test(upiAmount) && Number(upiAmount) > 0
    ? `upi://pay?${new URLSearchParams({ pa: context.direct_upi_id, pn: context.committee.name_en, am: Number(upiAmount).toFixed(2), cu: 'INR' })}`
    : ''
  return <form onSubmit={submit} className={card}>
    {context.token_books.length ? <Field k="tokenBook"><select className={input} value={form.token_book_code} onChange={e => set('token_book_code', e.target.value)}>
      <option value="" disabled>Select token book</option>{context.token_books.map(row => <option key={row.code} value={row.code}>{row.code} ({row.receipt_from}–{row.receipt_to}){row.next_receipt_no ? '' : ' · full'}</option>)}</select></Field> : null}
    <Field k="receipt">{context.token_books.length ? <select className={input} value={form.receipt_no} disabled={!form.receipt_no} required onChange={e => set('receipt_no', e.target.value)}>
      {form.receipt_no ? <option value={form.receipt_no}>{form.receipt_no} · Next receipt</option> : <option value="">No receipt available</option>}
    </select> : <input className={input} inputMode="numeric" value={form.receipt_no} onChange={e => set('receipt_no', e.target.value)}/>}
    </Field>
    <Field k="head"><select className={input} value={form.head_uuid} onChange={e => set('head_uuid', e.target.value)} required>
      <option value="">—</option>{heads.map(head => <option key={head.uuid} value={head.uuid}>{headLabel(head)}</option>)}</select></Field>
    <Field k="amount"><input className={input} inputMode="decimal" required readOnly={Boolean(fixedAmount)} value={fixedAmount || form.amount} onChange={e => set('amount', e.target.value)}/>
      {fixedAmount && <span className="text-xs text-stone-600">നിശ്ചിത തുക · Fixed price replaces any amount typed.</span>}
    </Field>
    <Field k="donor"><input className={input} value={form.donor_name} onChange={e => set('donor_name', e.target.value)}/></Field>
    <Field k="phone"><input className={input} inputMode="tel" required={mode === 'later'} value={form.donor_phone} onChange={e => set('donor_phone', e.target.value)}/>
      <span className="text-xs text-stone-600">രസീത് WhatsApp / SMS ആയി അയയ്ക്കും · Receipt is sent by WhatsApp or SMS</span></Field>
    <fieldset><legend><L k="mode"/></legend>
      <div className="mt-1.5 grid grid-cols-2 gap-2">{MODES.map(row => <button type="button" key={row.value} aria-pressed={mode === row.value} onClick={() => set('payment_mode', row.value)}
        className={`rounded-xl border-2 px-2 py-3 text-base font-medium ${mode === row.value ? 'border-orange-700 bg-orange-700 text-white' : 'border-stone-300 bg-white text-stone-800'}`}>
        <span className="block" lang="ml">{row.label[0]}</span><span className="block text-xs font-normal opacity-80">{row.label[1]}</span></button>)}</div>
    </fieldset>
    {mode === 'bank' ? <>
      <div className="grid grid-cols-3 gap-2">{BANK_KINDS.map(([value, label]) => <label key={value} className={`rounded-xl border-2 p-3 text-center text-base ${form.bank_kind === value ? 'border-orange-700 bg-orange-50 font-semibold' : 'border-stone-300 bg-white'}`}>
        <input type="radio" className="sr-only" name="bank_kind" value={value} checked={form.bank_kind === value} onChange={() => set('bank_kind', value)}/>{label}</label>)}</div>
      <label className="block"><span className="block text-base font-semibold">റഫറൻസ് നമ്പർ · Reference no.</span><span className="block text-xs text-stone-500">UPI ref / UTR / cheque no.</span>
        <input className={input} required={!isUpi} value={form.reference} onChange={e => set('reference', e.target.value)}/>
        {isUpi && <span className="text-xs text-stone-600">UPI transaction number is optional.</span>}
      </label>
      {isUpi && context.direct_upi_id && <div className="rounded-xl border border-stone-200 bg-white p-4 text-center">
        <p className="font-semibold">Scan to pay temple UPI{upiUrl ? ` · ${rupees(upiAmount)}` : ''}</p>
        <p className="break-all text-sm text-stone-600">{context.committee.name_en} · {context.direct_upi_id}</p>
        {upiUrl ? <>
          <div className="my-2 flex justify-center"><QRCodeSVG value={upiUrl} size={180} includeMargin/></div>
          <a className="text-sm font-semibold text-orange-800 underline" href={upiUrl}>Open UPI app</a>
        </> : <p className="mt-2 text-sm">Enter the collection amount to show the QR.</p>}
        <p className="mt-2 text-sm text-stone-600">Confirm the temple received the payment before saving the receipt.</p>
      </div>}
    </> : null}
    {mode === 'online' ? <p className="text-sm text-stone-600">Save to show a payment QR. The receipt is confirmed automatically when the payment arrives.</p> : null}
    {mode === 'later' ? <p className="text-sm text-stone-600">A proforma invoice with a pay link is sent to the donor.</p> : null}
    <button className={button} disabled={state.busy || (context.token_books.length > 0 && !form.receipt_no)}><span className="text-center"><L k="save" onDark/></span></button>
    {state.result ? <ReceiptResult key={state.result.invoice_uuid} result={state.result} bookUuid={bookUuid} onPaid={onSaved}/> : null}
    <FieldSaveError error={state.error} scope={scope} onAbandon={() => setState(current => ({ ...current, error: '' }))}/>
  </form>
}

function HandoverForm({ context, bookUuid, onSaved }) {
  const [form, setForm] = useState({ token_book_code: context.token_books[0]?.code || '', receipt_start: '', receipt_end: '', declared_total: '', cash_amount: '', bank_amount: '', bank_reference: '', close_token_book: false })
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const scope = fieldScope(context, bookUuid, 'remittance')
  const handoverBook = context.token_books.find(row => row.code === form.token_book_code)
  // Panam elpikkal: fill the book total from the receipts already recorded in this token book (editable).
  const bookTotal = handoverBook && Number(handoverBook.recorded_total) > 0 ? String(handoverBook.recorded_total) : ''
  const lastUsed = handoverBook ? (handoverBook.next_receipt_no ? handoverBook.next_receipt_no - 1 : handoverBook.receipt_to) : ''
  useEffect(() => {
    if (!handoverBook) return
    setForm(current => ({ ...current, receipt_start: handoverBook.receipt_from, receipt_end: lastUsed >= handoverBook.receipt_from ? lastUsed : '', declared_total: bookTotal,
      cash_amount: bookTotal, bank_amount: '' }))
  }, [handoverBook?.code, bookTotal]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (name, value) => setForm(current => ({ ...current, [name]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (!confirmSave(`Token book ${form.token_book_code || '—'} · Receipts ${form.receipt_start || '—'} to ${form.receipt_end || '—'} · Total ${rupees(form.declared_total || 0)}`)) return
    setState({ busy: true, error: '', done: '' })
    try {
      const body = { ...form, declared_total: form.declared_total || '0', cash_amount: form.cash_amount || '0', bank_amount: form.bank_amount || '0' }
      const data = await submitField(scope, `books/${bookUuid}/field/remittances`, body)
      setForm(current => ({ ...current, receipt_start: '', receipt_end: '', declared_total: '', cash_amount: '', bank_amount: '', bank_reference: '', close_token_book: false }))
      setState({ busy: false, error: '', done: `✓ ${T.saved[0]} · treasurer will confirm` + (data.mismatch ? ` · ⚠ ${rupees(data.recorded_total)} recorded vs ${rupees(data.declared_total)} in book` : '') })
      onSaved?.()
    } catch (error) {
      setState({ busy: false, error: error.message, done: '' })
    }
  }
  return <form onSubmit={submit} className={card}>
    {context.token_books.length ? <Field k="tokenBook"><select className={input} value={form.token_book_code} onChange={e => set('token_book_code', e.target.value)}>
      <option value="">—</option>{context.token_books.map(row => <option key={row.code} value={row.code}>{row.code}</option>)}</select></Field> : null}
    {handoverBook ? <p className="rounded-xl bg-stone-100 p-3 text-sm" role="note">
      രസീതുകൾ · Receipts {handoverBook.receipt_from}–{handoverBook.receipt_to} · First {handoverBook.receipt_from} · Last {handoverBook.receipt_to}
      {handoverBook.next_receipt_no ? ` · Next available ${handoverBook.next_receipt_no}` : ' · No receipts left'}</p> : null}
    <div className="grid grid-cols-2 gap-3">
      <Field k="start"><input className={input} inputMode="numeric" value={form.receipt_start} onChange={e => set('receipt_start', e.target.value)}/></Field>
      <Field k="end"><input className={input} inputMode="numeric" value={form.receipt_end} onChange={e => set('receipt_end', e.target.value)}/></Field>
    </div>
    <Field k="bookTotal"><input className={input} inputMode="decimal" value={form.declared_total} onChange={e => set('declared_total', e.target.value)}/></Field>
    <Field k="cash"><input className={input} inputMode="decimal" value={form.cash_amount} onChange={e => set('cash_amount', e.target.value)}/></Field>
    <Field k="bank"><input className={input} inputMode="decimal" value={form.bank_amount} onChange={e => set('bank_amount', e.target.value)}/></Field>
    {Number(form.bank_amount) > 0 ? <Field k="bankRef"><input className={input} value={form.bank_reference} onChange={e => set('bank_reference', e.target.value)} required/></Field> : null}
    <label className="flex items-center gap-3 rounded-xl border border-stone-300 p-3"><input type="checkbox" className="h-6 w-6" checked={form.close_token_book} onChange={e => set('close_token_book', e.target.checked)}/><L k="closeBook"/></label>
    <button className={button} disabled={state.busy}><span className="text-center"><L k="save" onDark/></span></button>
    {state.done ? <p className="rounded-lg bg-amber-50 p-3" role="status">{state.done}</p> : null}
    <FieldSaveError error={state.error} scope={scope} onAbandon={() => setState(current => ({ ...current, error: '' }))}/>
  </form>
}

function FieldExtra({ mode, bookUuid, context }) {
  const materials = mode === 'materials'
  const [rows, setRows] = useState([])
  const [selected, select] = useState('')
  const [state, setState] = useState({ busy: false, error: '', done: '', link: '' })
  const base = `books/${bookUuid}`
  const scope = fieldScope(context, bookUuid, mode)
  const item = rows.find(row => row.uuid === selected)
  useEffect(() => {
    let active = true
    committeeApi(`${base}/${materials ? 'stock' : 'sponsorships'}`).then(data => {
      if (active) setRows(data.filter(row => materials || (row.is_active && !row.sold_out)))
    }, error => { if (active) setState(current => ({ ...current, error: error.message })) })
    return () => { active = false }
  }, [base, materials])

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    if (!confirmSave(`${item?.name_ml || item?.name_en || ''}${materials ? ` · ${values.quantity}` : ` · ${values.share_percent}%`}${values.donor_name || values.sponsor_name ? ` · ${values.donor_name || values.sponsor_name}` : ''}`)) return
    setState({ busy: true, error: '', done: '', link: '' })
    try {
      const body = materials
        ? { ...values, kind: 'in', donor_phone: normalizeCommitteePhone(values.donor_phone) }
        : { ...values, amount: values.amount || null, sponsor_phone: normalizeCommitteePhone(values.sponsor_phone) }
      const saved = await submitField(scope, `${base}/${materials ? 'stock/movements' : 'programme-reservations'}`, body)
      form.reset()
      select('')
      setState({ busy: false, error: '', done: materials ? `${saved.item} · ${saved.quantity}` : saved.invoice.number, link: saved.invoice?.pay_url })
      if (!materials) {
        committeeApi(`${base}/sponsorships`).then(data => setRows(data.filter(row => row.is_active && !row.sold_out)), () => {})
      }
    } catch (error) {
      setState({ busy: false, error: error.message, done: '', link: '' })
    }
  }
  return <form onSubmit={submit} className={card}>
    <Field k={materials ? 'material' : 'item'}><select className={input} name="item_uuid" value={selected} onChange={event => select(event.target.value)} required>
      <option value="">—</option>{rows.map(row => <option key={row.uuid} value={row.uuid}>{row.name_ml || row.name_en}{materials ? ` (${row.unit})` : ''}</option>)}
    </select></Field>
    {materials ? <Field k="quantity"><input className={input} name="quantity" inputMode="decimal" required/></Field> :
      <Field k="share"><select className={input} name="share_percent" key={selected}>
        {item?.free_full > 0 && <option value="100">100%</option>}
        {item?.free_half > 0 && <option value="50">50%</option>}
      </select></Field>}
    {!materials && item?.price == null && selected && <Field k="amount"><input className={input} name="amount" inputMode="decimal" required/></Field>}
    <Field k={materials ? 'donor' : 'sponsor'}><input className={input} name={materials ? 'donor_name' : 'sponsor_name'} required={!materials}/></Field>
    <Field k="phone"><input className={input} name={materials ? 'donor_phone' : 'sponsor_phone'} inputMode="tel"/></Field>
    <button className={button} disabled={state.busy || !selected}><span className="text-center"><L k="save" onDark/></span></button>
    {state.done && <p role="status">{T.saved[0]} · {state.done}</p>}
    {state.link && <a className="underline" href={state.link}>പേയ്മെന്റ് ലിങ്ക് · Payment link</a>}
    <FieldSaveError error={state.error} scope={scope} onAbandon={() => setState(current => ({ ...current, error: '' }))}/>
  </form>
}

const TABS = ['collect', 'handover', 'mine', 'sponsorship', 'materials']
const TAB_ICONS = { collect: ReceiptText, handover: HandCoins, mine: Wallet, sponsorship: CalendarDays, materials: Package }
const TAB_SHORT = { collect: 'സംഭാവന', handover: 'ഏൽപ്പിക്കൽ', mine: 'എന്റെ കണക്ക്', sponsorship: 'പരിപാടി', materials: 'സാധനങ്ങൾ' }

export default function CommitteeField() {
  const [session, setSession] = useState(null)
  const [committees, setCommittees] = useState(null)
  const [bookUuid, setBookUuid] = useState('')
  const [context, setContext] = useState(null)
  const [tab, setTab] = useState('collect')
  const [error, setError] = useState('')
  const [identity, setIdentity] = useState(null)

  useEffect(() => {
    setSession(readCommitteeSession())
    // Stable, shareable URL: /festival/committee/field?book=<uuid>&tab=collect survives reloads.
    const params = new URLSearchParams(window.location.search)
    if (params.get('book')) setBookUuid(params.get('book'))
    if (TABS.includes(params.get('tab'))) setTab(params.get('tab'))
  }, [])
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (bookUuid) params.set('book', bookUuid); else params.delete('book')
    params.set('tab', tab)
    const next = `${window.location.pathname}?${params}`
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', next)
  }, [bookUuid, tab])
  useEffect(() => {
    if (!session?.token) return
    let active = true
    committeeApi('committees').then(rows => {
      if (!active) return
      setCommittees(rows)
      const open = rows.flatMap(row => row.books).filter(book => book.status === 'open')
      setBookUuid(current => (current && open.some(book => book.uuid === current)) ? current : (open.length === 1 ? open[0].uuid : ''))
    }).catch(err => {
      if (!active) return
      setError(err.message)
      if (err.status === 401) setSession(null)
    })
    return () => { active = false }
  }, [session])
  useEffect(() => {
    if (!bookUuid) return
    let active = true
    committeeApi(`public/books/${bookUuid}/identity`, { session: null }).then(data => { if (active) setIdentity(data) }, () => {})
    return () => { active = false }
  }, [bookUuid])
  const books = useMemo(() => (committees || []).flatMap(row => row.books.filter(book => book.status === 'open')), [committees])
  const canLoadBook = Boolean(session?.token && books.some(book => book.uuid === bookUuid))
  const loadContext = useCallback(() => {
    if (!canLoadBook) return
    let active = true
    committeeApi(`books/${bookUuid}/field`).then(data => {
      if (active) setContext({ bookUuid, data })
    }).catch(err => {
      if (!active) return
      setError(err.message)
      if (err.status === 401) setSession(null)
    })
    return () => { active = false }
  }, [bookUuid, canLoadBook])
  useEffect(loadContext, [loadContext])
  const current = canLoadBook && context?.bookUuid === bookUuid ? context.data : null

  const logout = async () => {
    if (!window.confirm(T.confirmLogout)) return
    try { await committeeApi('auth/logout', { method: 'POST' }) } catch { /* the local session is cleared anyway */ }
    clearCommitteeSession()
    setSession(null); setCommittees(null); setContext(null); setBookUuid('')
  }

  return <main className="mx-auto min-h-screen max-w-md bg-stone-100 px-4 pb-28 pt-4 text-stone-900" lang="ml">
    <header className="-mx-4 -mt-4 mb-4 flex items-center justify-between gap-3 bg-orange-700 px-4 py-3 text-white">
      <div className="flex min-w-0 items-center gap-3">
        {session && identity?.logo_id ? <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-white"><CommitteeLogo identity={identity} className="h-10 w-10 object-contain"/></span> : null}
        <div className="min-w-0"><h1 className="truncate text-lg font-bold">{session?.committee?.name_ml || session?.committee?.name_en || T.title[0]}</h1><p className="truncate text-sm text-white/90">{T.title[0]} · {T.title[1]}</p></div>
      </div>
      {session ? <button type="button" onClick={logout} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border-2 border-white px-3 py-1.5 text-sm font-semibold active:bg-orange-800"><LogOut size={18} aria-hidden="true"/><span><span lang="ml" className="block leading-tight">{T.logout[0]}</span><span lang="en" className="block text-xs font-normal leading-tight">{T.logout[1]}</span></span></button> : null}
    </header>
    {error ? <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
    {!session?.token ? <Login identity={identity} onDone={() => { setError(''); setSession(readCommitteeSession()) }}/> : <>
      {books.length > 1 ? <Field k="book"><select className={`${input} mb-3`} value={bookUuid} onChange={e => setBookUuid(e.target.value)}>
        <option value="">—</option>{books.map(book => <option key={book.uuid} value={book.uuid}>{book.name_ml || book.name}</option>)}</select></Field> : null}
      {current ? <>
        <h2 className="mb-3 text-xl font-bold text-stone-900" lang="ml">{T[tab][0]} <span lang="en" className="block text-sm font-normal text-stone-600">{T[tab][1]}</span></h2>
        {tab === 'collect' && current.token_books.length === 0 && <p lang="en" role="status" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">No issued token book is available. Ask the committee admin or treasurer to issue one for numbered field receipts.</p>}
        {tab === 'collect' ? <CollectionForm key={bookUuid} context={current} bookUuid={bookUuid} onSaved={loadContext}/> : null}
        {tab === 'handover' ? <HandoverForm key={bookUuid} context={current} bookUuid={bookUuid} onSaved={loadContext}/> : null}
        {['materials', 'sponsorship'].includes(tab) && <FieldExtra key={`${bookUuid}:${tab}`} mode={tab} context={current} bookUuid={bookUuid}/>}
        {tab === 'mine' ? <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <L k="pending"/>
          <p className="text-5xl font-bold text-orange-800">{rupees(current.cash?.pending)}</p>
          <dl className="divide-y divide-stone-200 text-base">
            {[['പിരിച്ചത്', 'Collected', current.cash?.collected], ['ഏൽപ്പിച്ചത്', 'Handed over', current.cash?.remitted], ['സ്ഥിരീകരണം കാത്തിരിക്കുന്നു', 'Awaiting confirmation', current.cash?.awaiting_confirmation]].map(([ml, en, value]) =>
              <div key={en} className="flex items-center justify-between gap-3 py-3"><dt><span lang="ml" className="block font-semibold">{ml}</span><span lang="en" className="text-sm text-stone-600">{en}</span></dt><dd className="text-lg font-semibold tabular-nums">{rupees(value)}</dd></div>)}
          </dl>
          {current.cash?.days_held ? <p className={`text-sm ${current.cash.days_held > 5 ? 'font-semibold text-red-700' : 'text-stone-600'}`}>{current.cash.days_held} days since the oldest unremitted collection</p> : null}
        </section> : null}
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]" aria-label="Field forms">
          <div className="mx-auto grid max-w-md grid-cols-5">
            {TABS.map(name => { const Icon = TAB_ICONS[name]; return <button key={name} aria-pressed={tab === name} aria-label={T[name][1]} onClick={() => setTab(name)}
              className={`flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 py-2 text-xs font-semibold ${tab === name ? 'text-orange-800' : 'text-stone-600'}`}>
              <span className={`rounded-full px-4 py-1 ${tab === name ? 'bg-orange-100' : ''}`}><Icon size={24} aria-hidden="true"/></span><span lang="ml" className="leading-tight">{TAB_SHORT[name]}</span></button> })}
          </div>
        </nav>
      </> : !error && (canLoadBook || committees === null ? <p role="status">Loading…</p>
        : books.length === 0 ? <p role="status" lang="en">No open event book is available. Ask the committee admin or treasurer to set one up.</p> : null)}
    </>}
  </main>
}
