'use client'

// Festival committee field app: Malayalam-first, large touch targets, one-handed use, safe retries on weak networks.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { clearCommitteeSession, committeeApi, headLabel, pendingKey, readCommitteeSession, rupees, saveCommitteeSession, settleKey } from '@/lib/committee-api'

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
  head: ['ഇനം / ദീപം', 'Item / Deepam'],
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
}
const L = ({ k }) => <span><span className="block text-base font-semibold" lang="ml">{T[k][0]}</span><span className="block text-xs text-stone-500">{T[k][1]}</span></span>

const input = 'mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg focus:border-orange-600 focus:outline-none'
const button = 'w-full rounded-xl bg-orange-700 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50'

function Field({ k, children }) {
  return <label className="block"><L k={k}/>{children}</label>
}

function Login({ onDone }) {
  const [mobile, setMobile] = useState('')
  const [challenge, setChallenge] = useState(null)
  const [otp, setOtp] = useState('')
  const [choices, setChoices] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const e164 = mobile.startsWith('+') ? mobile : `+91${mobile.replace(/\D/g, '')}`
  const run = async (task) => { setBusy(true); setError(''); try { await task() } catch (err) { setError(err.message) } finally { setBusy(false) } }
  const finish = (data) => {
    if (data.choose_committee) { setChoices(data); return }
    saveCommitteeSession({ token: data.token, member: data.member, committee: data.committee, expires_at: data.expires_at })
    onDone()
  }
  const device = typeof navigator === 'undefined' ? '' : navigator.userAgent.slice(0, 70)
  if (choices) return <div className="space-y-3">{choices.choose_committee.map(row => (
    <button key={row.listing_uuid} className={button} disabled={busy} onClick={() => run(async () => finish(await committeeApi('auth/otp/verify', { method: 'POST', session: null, body: { mobile_e164: e164, pick_token: choices.pick_token, listing_uuid: row.listing_uuid, device_label: device } })))}>
      {row.name_ml || row.name_en} · {row.role}
    </button>))}</div>
  return <div className="space-y-4">
    {!challenge ? <>
      <Field k="mobile"><input className={input} inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} placeholder="9876543210"/></Field>
      <button className={button} disabled={busy || e164.length < 12} onClick={() => run(async () => setChallenge(await committeeApi('auth/otp/request', { method: 'POST', session: null, body: { mobile_e164: e164 } })))}><L k="sendOtp"/></button>
    </> : <>
      {challenge.debug_otp ? <p className="rounded-lg bg-amber-50 p-2 text-sm">Local test OTP: {challenge.debug_otp}</p> : null}
      <Field k="otp"><input className={`${input} tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}/></Field>
      <button className={button} disabled={busy || otp.length !== 6} onClick={() => run(async () => finish(await committeeApi('auth/otp/verify', { method: 'POST', session: null, body: { mobile_e164: e164, challenge_uuid: challenge.challenge_uuid, otp, device_label: device } })))}><L k="verify"/></button>
    </>}
    {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
  </div>
}

function CollectionForm({ context, bookUuid, onSaved }) {
  const firstToken = context.token_books[0]
  const [form, setForm] = useState({ token_book_code: firstToken?.code || '', receipt_no: '', head_uuid: firstToken?.default_head_uuid || '', amount: '', donor_name: '', donor_phone: '', payment_mode: 'cash' })
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const heads = context.heads
  const set = (name, value) => setForm(current => {
    const next = { ...current, [name]: value }
    if (name === 'head_uuid') {
      const head = heads.find(row => row.uuid === value)
      if (head?.default_amount && !current.amount) next.amount = String(Number(head.default_amount))
    }
    return next
  })
  const submit = async (event) => {
    event.preventDefault()
    setState({ busy: true, error: '', done: '' })
    try {
      const phone = form.donor_phone ? (form.donor_phone.startsWith('+') ? form.donor_phone : `+91${form.donor_phone.replace(/\D/g, '')}`) : ''
      const data = await committeeApi(`books/${bookUuid}/field/collections`, { method: 'POST', idempotencyKey: pendingKey('collection'), body: { ...form, donor_phone: phone, head_uuid: form.head_uuid || null } })
      settleKey('collection')
      setState({ busy: false, error: '', done: `${data.number} · ${rupees(data.amount)}` })
      setForm(current => ({ ...current, receipt_no: current.receipt_no && /^\d+$/.test(current.receipt_no) ? String(Number(current.receipt_no) + 1) : '', amount: '', donor_name: '', donor_phone: '' }))
      onSaved?.()
    } catch (error) {
      setState({ busy: false, error: error.message, done: '' })
    }
  }
  return <form onSubmit={submit} className="space-y-4">
    {context.token_books.length ? <Field k="tokenBook"><select className={input} value={form.token_book_code} onChange={e => set('token_book_code', e.target.value)}>
      <option value="">—</option>{context.token_books.map(row => <option key={row.code} value={row.code}>{row.code} ({row.receipt_from}–{row.receipt_to})</option>)}</select></Field> : null}
    <Field k="receipt"><input className={input} inputMode="numeric" value={form.receipt_no} onChange={e => set('receipt_no', e.target.value)}/></Field>
    <Field k="head"><select className={input} value={form.head_uuid} onChange={e => set('head_uuid', e.target.value)} required>
      <option value="">—</option>{heads.map(head => <option key={head.uuid} value={head.uuid}>{headLabel(head)}</option>)}</select></Field>
    <Field k="amount"><input className={input} inputMode="decimal" required value={form.amount} onChange={e => set('amount', e.target.value)}/></Field>
    <Field k="donor"><input className={input} value={form.donor_name} onChange={e => set('donor_name', e.target.value)}/></Field>
    <Field k="phone"><input className={input} inputMode="tel" value={form.donor_phone} onChange={e => set('donor_phone', e.target.value)}/></Field>
    <Field k="mode"><select className={input} value={form.payment_mode} onChange={e => set('payment_mode', e.target.value)}>
      <option value="cash">പണം · Cash</option><option value="upi">UPI</option><option value="bank">ബാങ്ക് · Bank</option><option value="cheque">ചെക്ക് · Cheque</option></select></Field>
    <button className={button} disabled={state.busy}><L k="save"/></button>
    {state.done ? <p className="rounded-lg bg-green-50 p-3 text-green-800" role="status">✓ {T.saved[0]} · {state.done}</p> : null}
    {state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{state.error}</p> : null}
  </form>
}

function HandoverForm({ context, bookUuid, onSaved }) {
  const [form, setForm] = useState({ token_book_code: context.token_books[0]?.code || '', receipt_start: '', receipt_end: '', declared_total: '', cash_amount: '', bank_amount: '', bank_reference: '', close_token_book: false })
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const set = (name, value) => setForm(current => ({ ...current, [name]: value }))
  const submit = async (event) => {
    event.preventDefault()
    setState({ busy: true, error: '', done: '' })
    try {
      const body = { ...form, declared_total: form.declared_total || '0', cash_amount: form.cash_amount || '0', bank_amount: form.bank_amount || '0' }
      const data = await committeeApi(`books/${bookUuid}/field/remittances`, { method: 'POST', idempotencyKey: pendingKey('remittance'), body })
      settleKey('remittance')
      setState({ busy: false, error: '', done: `✓ ${T.saved[0]} · treasurer will confirm` + (data.mismatch ? ` · ⚠ ${rupees(data.recorded_total)} recorded vs ${rupees(data.declared_total)} in book` : '') })
      onSaved?.()
    } catch (error) {
      setState({ busy: false, error: error.message, done: '' })
    }
  }
  return <form onSubmit={submit} className="space-y-4">
    {context.token_books.length ? <Field k="tokenBook"><select className={input} value={form.token_book_code} onChange={e => set('token_book_code', e.target.value)}>
      <option value="">—</option>{context.token_books.map(row => <option key={row.code} value={row.code}>{row.code}</option>)}</select></Field> : null}
    <div className="grid grid-cols-2 gap-3">
      <Field k="start"><input className={input} inputMode="numeric" value={form.receipt_start} onChange={e => set('receipt_start', e.target.value)}/></Field>
      <Field k="end"><input className={input} inputMode="numeric" value={form.receipt_end} onChange={e => set('receipt_end', e.target.value)}/></Field>
    </div>
    <Field k="bookTotal"><input className={input} inputMode="decimal" value={form.declared_total} onChange={e => set('declared_total', e.target.value)}/></Field>
    <Field k="cash"><input className={input} inputMode="decimal" value={form.cash_amount} onChange={e => set('cash_amount', e.target.value)}/></Field>
    <Field k="bank"><input className={input} inputMode="decimal" value={form.bank_amount} onChange={e => set('bank_amount', e.target.value)}/></Field>
    {Number(form.bank_amount) > 0 ? <Field k="bankRef"><input className={input} value={form.bank_reference} onChange={e => set('bank_reference', e.target.value)} required/></Field> : null}
    <label className="flex items-center gap-3 rounded-xl border border-stone-300 p-3"><input type="checkbox" className="h-6 w-6" checked={form.close_token_book} onChange={e => set('close_token_book', e.target.checked)}/><L k="closeBook"/></label>
    <button className={button} disabled={state.busy}><L k="save"/></button>
    {state.done ? <p className="rounded-lg bg-amber-50 p-3" role="status">{state.done}</p> : null}
    {state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{state.error}</p> : null}
  </form>
}

export default function CommitteeField() {
  const [session, setSession] = useState(null)
  const [committees, setCommittees] = useState([])
  const [bookUuid, setBookUuid] = useState('')
  const [context, setContext] = useState(null)
  const [tab, setTab] = useState('collect')
  const [error, setError] = useState('')

  useEffect(() => { setSession(readCommitteeSession()) }, [])
  useEffect(() => {
    if (!session?.token) return
    committeeApi('committees').then(rows => {
      setCommittees(rows)
      const open = rows.flatMap(row => row.books).filter(book => book.status === 'open')
      if (open.length === 1) setBookUuid(open[0].uuid)
    }).catch(err => { setError(err.message); if (err.status === 401) setSession(null) })
  }, [session])
  const loadContext = useCallback(() => {
    if (!bookUuid) return
    committeeApi(`books/${bookUuid}/field`).then(setContext).catch(err => setError(err.message))
  }, [bookUuid])
  useEffect(loadContext, [loadContext])
  const books = useMemo(() => committees.flatMap(row => row.books.filter(book => book.status === 'open')), [committees])

  const logout = async () => {
    try { await committeeApi('auth/logout', { method: 'POST' }) } catch { /* the local session is cleared anyway */ }
    clearCommitteeSession()
    setSession(null); setContext(null); setBookUuid('')
  }

  return <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-4 pb-16 pt-6" lang="ml">
    <header className="mb-6 flex items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-stone-900">{T.title[0]}</h1><p className="text-sm text-stone-500">{session?.committee?.name_ml || session?.committee?.name_en || T.title[1]}</p></div>
      {session ? <button onClick={logout} className="rounded-lg border border-stone-300 px-3 py-2 text-sm"><L k="logout"/></button> : null}
    </header>
    {error ? <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p> : null}
    {!session?.token ? <Login onDone={() => { setError(''); setSession(readCommitteeSession()) }}/> : <>
      {books.length > 1 ? <Field k="book"><select className={`${input} mb-4`} value={bookUuid} onChange={e => setBookUuid(e.target.value)}>
        <option value="">—</option>{books.map(book => <option key={book.uuid} value={book.uuid}>{book.name_ml || book.name}</option>)}</select></Field> : null}
      {context ? <>
        <nav className="mb-5 grid grid-cols-3 gap-2" aria-label="Field forms">
          {['collect', 'handover', 'mine'].map(name => <button key={name} onClick={() => setTab(name)} className={`rounded-xl px-2 py-3 text-sm font-semibold ${tab === name ? 'bg-orange-700 text-white' : 'border border-stone-300 bg-white'}`}>{T[name][0]}</button>)}
        </nav>
        {tab === 'collect' ? <CollectionForm context={context} bookUuid={bookUuid} onSaved={loadContext}/> : null}
        {tab === 'handover' ? <HandoverForm context={context} bookUuid={bookUuid} onSaved={loadContext}/> : null}
        {tab === 'mine' ? <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <L k="pending"/>
          <p className="text-4xl font-bold">{rupees(context.cash?.pending)}</p>
          <p className="text-sm text-stone-600">Collected {rupees(context.cash?.collected)} · Remitted {rupees(context.cash?.remitted)} · Awaiting {rupees(context.cash?.awaiting_confirmation)}</p>
          {context.cash?.days_held ? <p className={`text-sm ${context.cash.days_held > 5 ? 'font-semibold text-red-700' : 'text-stone-600'}`}>{context.cash.days_held} days since the oldest unremitted collection</p> : null}
        </section> : null}
      </> : bookUuid ? <p>Loading…</p> : null}
    </>}
  </main>
}
