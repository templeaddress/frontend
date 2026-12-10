'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PublicShell } from '@/components/ui'
import { clientApi } from '@/lib/client-api'
import { formAttempt } from '@/lib/committee-api'
import { staffDownload } from './StaffData'
import { ChevronDown, ExternalLink, Filter } from 'lucide-react'

const roles = ['collector', 'accountant', 'treasurer', 'committee_admin', 'viewer']
const modes = ['cash', 'upi', 'bank', 'cheque']
const templates = ['pooram', 'lakshadeepam', 'navarathri']
const sections = {
  Income: 'entries', Heads: 'heads', Collections: 'remittances', 'Token books': 'token-books',
  Invoices: 'invoices', Expenses: 'bills', 'Donated stock': 'stock', Sponsorships: 'sponsorships',
  'Programme Reservations': 'programme-reservations', Budget: 'budget', Reports: null, Import: null, Members: 'members', 'Field sessions': 'sessions', Payees: 'parties',
}
const collectorSections = ['Collections', 'Donated stock', 'Sponsorships']
const configureSections = ['Import']
const adminSections = ['Field sessions']
const committeeSections = ['Members', 'Field sessions', 'Payees']
const sectionGroups = {
  Accounts: ['Income', 'Collections', 'Invoices', 'Expenses', 'Budget', 'Reports'],
  Festival: ['Donated stock', 'Sponsorships', 'Programme Reservations'],
  Setup: ['Heads', 'Token books', 'Members', 'Field sessions', 'Payees', 'Import'],
}
const sectionLabel = section => section === 'Heads' ? 'Income and expense categories' : section === 'Sponsorships' ? 'Programme Sponsorships' : section
const tokenBookStatuses = [['issued', 'Issued'], ['closed', 'Closed (returned)'], ['cancelled', 'Cancelled']]
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const money = value => currency.format(Number(value))

const field = (name, label, props = {}) => ({ name, label, ...props })
const optional = (name, label, props) => field(name, label, { optional: true, ...props })
const choices = (values) => values.map(value => [value, value.replaceAll('_', ' ')])
const amount = (name = 'amount', label = 'Amount (₹)') => field(name, label, { type: 'number', min: '0.01', step: '0.01' })
const named = (rows, name = 'name') => rows.map(row => [row.uuid, row[name]])
const paymentFields = [amount(), field('mode', 'Payment method', { options: choices(modes) }), optional('reference', 'Reference')]

function useResource(path) {
  const [result, setResult] = useState(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!path) return
    let current = true
    clientApi(path).then(value => {
      if (current) setResult({ path, version, value })
    }, error => {
      if (current) setResult({ path, version, error: error.message })
    })
    return () => { current = false }
  }, [path, version])
  return {
    value: result?.path === path ? result.value : undefined,
    error: result?.path === path ? result.error : undefined,
    loading: Boolean(path && (result?.path !== path || result.version !== version)),
    reload: () => setVersion(previous => previous + 1),
  }
}

function EntryForm({ label, path, fields, after, transform, method = 'POST', idempotent = false, confirmation, compact = false }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [retry, setRetry] = useState(null)
  const [live, setLive] = useState({})
  // A field with `when: { other: 'value' }` is shown only while that other field holds the value.
  const current = name => live[name] ?? fields.find(item => item.name === name)?.initial ?? ''
  const visible = fields.filter(item => !item.when || Object.entries(item.when).every(([name, value]) => current(name) === value))
  async function submit(event) {
    event.preventDefault()
    if (busy || (confirmation && !window.confirm(confirmation))) return
    const form = event.currentTarget
    const data = new FormData(form)
    const values = Object.fromEntries([...data].filter(([, value]) => typeof value === 'string' ? value !== '' : value.size))
    for (const item of fields.filter(entry => entry.multiple)) values[item.name] = data.getAll(item.name).filter(Boolean)
    let body = transform ? transform(values) : values
    if (Object.values(values).some(value => value instanceof File)) {
      body = new FormData()
      for (const [key, value] of Object.entries(values)) body.append(key, value)
    }
    const attempt = formAttempt(values, retry)
    setRetry(attempt)
    setBusy(true)
    setFailure('')
    setMessage('')
    try {
      const result = await clientApi(path, { method, body, headers: idempotent ? { 'Idempotency-Key': attempt.key } : {} })
      form.reset()
      setLive({})
      setRetry(null)
      setMessage('Saved.')
      after?.(result)
    } catch (error) {
      const details = Object.entries(error.fields || {}).flatMap(([name, messages]) =>
        [messages].flat(Infinity).filter(value => typeof value === 'string' && value.trim())
          .map(value => `${fields.find(item => item.name === name)?.label || name.replaceAll('_', ' ')}: ${value}`)
      )
      setFailure(details.length ? details.join(' ') : error.message)
    } finally {
      setBusy(false)
    }
  }
  return <form className="card my-3 p-4" onSubmit={submit} aria-label={label} onChange={event => setLive(previous => ({ ...previous, [event.target.name]: event.target.value }))}>
    {fields.length > 0 && <h3 className="mb-3 text-base font-semibold text-brown-900">{label}</h3>}
    {fields.length > 0 && <div className={`mb-4 grid gap-4 ${fields.length > 1 && !compact ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}>{visible.map(({ name, label: caption, options, optional: notRequired, initial, when, multiple, ...props }) =>
      <label key={name} className="grid content-start gap-1.5 text-sm font-semibold text-brown-800">
        <span>{caption}{!notRequired && <span aria-hidden="true" className="ml-0.5 text-red-700">*</span>}</span>
        {options && multiple ? <select className="input h-32" name={name} multiple>
          {options.map(([value, option]) => <option key={value} value={value}>{option}</option>)}
        </select> : options ? <select className="input" name={name} required={!notRequired} defaultValue={initial || ''}>
          <option value="">{notRequired ? 'None' : 'Select'}</option>
          {options.map(([value, option]) => <option key={value} value={value}>{option}</option>)}
        </select> : <input className="input" name={name} required={!notRequired} defaultValue={initial} {...props}/>}
      </label>)}</div>}
    <button className="btn-p w-full sm:w-auto" disabled={busy}>{busy ? 'Saving…' : label}</button>
    {message && <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-900">{message}</p>}
    {failure && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{failure}</p>}
  </form>
}

const columns = {
  Income: ['entry_date', 'head', 'particulars', 'amount', 'status'],
  Heads: ['name_en', 'name_ml', 'kind', 'default_amount'],
  Collections: ['member', 'token_book', 'declared_total', 'recorded_total', 'cash_amount', 'bank_amount', 'status', 'review_note'],
  'Token books': ['code', 'issued_to', 'receipt_from', 'receipt_to', 'receipts_used', 'recorded_total', 'status'],
  Budget: ['head', 'budget', 'actual', 'variance', 'previous_actual', 'note'],
  'Field sessions': ['member', 'role', 'device_label', 'last_used_at', 'expires_at', 'active'],
  Invoices: ['number', 'party_name', 'total', 'paid', 'balance', 'status'],
  Expenses: ['number', 'payee_name', 'amount', 'paid', 'due', 'status'],
  'Donated stock': ['name_en', 'unit', 'received', 'issued', 'balance'],
  Sponsorships: ['name_en', 'event_date', 'price', 'free_full', 'free_half'],
  'Programme Reservations': ['item', 'sponsor_name', 'share_percent', 'amount', 'status'],
  Members: ['name', 'role', 'department', 'is_active'],
  Payees: ['name', 'kind', 'phone'],
}
const moneyColumns = new Set(['amount', 'paid', 'due', 'total', 'price', 'declared_total', 'recorded_total', 'cash_amount', 'bank_amount', 'default_amount', 'previous_actual', 'budget', 'actual', 'variance'])
const dateColumns = new Set(['last_used_at', 'expires_at'])
const isMoneyColumn = (register, key) => moneyColumns.has(key) || (key === 'balance' && register === 'Invoices')
const columnLabel = key => key.replaceAll('_', ' ')

function registerValue(register, key, value) {
  if (value == null) return '—'
  if (key === 'head' && typeof value === 'object') return value.name_en || value.name_ml || '—'
  if (isMoneyColumn(register, key)) return money(value)
  if (dateColumns.has(key)) return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return key === 'status' || key === 'role' ? String(value).replaceAll('_', ' ') : String(value)
}

const actionSummary = 'flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-2 text-sm font-medium text-orange-800 hover:bg-orange-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-700 [&::-webkit-details-marker]:hidden'

function ActionSummary({ children }) {
  return <summary className={actionSummary}>{children}<ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180"/></summary>
}

function Register({ name, rows, actions, empty = 'No records yet.' }) {
  const keys = columns[name]
  return rows.length ? <div className="card my-3"><table role="table" aria-label={sectionLabel(name)} className="block w-full text-left text-sm xl:table">
    <thead role="rowgroup" className="sr-only xl:not-sr-only xl:table-header-group"><tr role="row">{keys.map(key => <th key={key} className={`p-3 capitalize ${isMoneyColumn(name, key) ? 'text-right' : ''}`} scope="col">{columnLabel(key)}</th>)}{actions && <th scope="col" className="p-3">Actions</th>}</tr></thead>
    <tbody role="rowgroup" className="block xl:table-row-group">{rows.map(row => <tr role="row" key={row.uuid} className="block border-b p-3 last:border-b-0 xl:table-row xl:p-0">
      {keys.map(key => <td role="cell" key={key} className={`flex justify-between gap-3 break-words py-1 xl:table-cell xl:p-3 ${isMoneyColumn(name, key) ? 'text-right tabular-nums' : ''}`}><span aria-hidden="true" className="shrink-0 font-medium capitalize text-stone-700 xl:hidden">{columnLabel(key)}</span><span className="min-w-0">{registerValue(name, key, row[key])}</span></td>)}
      {actions && <td role="cell" className="block min-w-0 border-t border-stone-100 pt-2 xl:table-cell xl:w-56 xl:border-0 xl:p-3"><div className="space-y-0.5">{actions(row)}</div></td>}
    </tr>)}</tbody>
  </table></div> : <p className="my-4 text-sm">{empty}</p>
}

function PaymentHistory({ path, after }) {
  const [open, setOpen] = useState(false)
  const detail = useResource(open ? path : null)
  return <details className="group" onToggle={event => setOpen(event.currentTarget.open)}><ActionSummary>Payment history</ActionSummary>
    {detail.loading && <p role="status">Loading payments…</p>}
    {detail.error && <p role="alert">{detail.error}</p>}
    {detail.value?.payments?.length === 0 && <p>No payments recorded.</p>}
    {detail.value?.payments?.map(payment => <div key={payment.uuid} className="my-2 border-t pt-2">
      <p>{payment.receipt_number || payment.voucher_no || payment.reference || payment.mode} · {money(payment.amount)} · {payment.status}</p>
      {payment.status === 'recorded' && <EntryForm label="Reverse payment" path={`${path}/payments/${payment.uuid}/reverse`}
        fields={[field('reason', 'Reason', { maxLength: 255 })]} confirmation="Reverse this payment in the committee accounts? This does not refund funds through a payment gateway." after={() => { detail.reload(); after() }}/>}
    </div>)}
  </details>
}

function SponsorshipRequests({ base, write, after }) {
  const requests = useResource(`${base}/sponsorship-requests`)
  const rows = Array.isArray(requests.value) ? requests.value : []
  const open = rows.filter(row => row.status === 'new')
  const reload = () => { requests.reload(); after() }
  return <div className="card my-3 p-4"><h3 className="font-semibold">Public sponsorship requests</h3>
    <p className="text-sm">Visitors only send their name, mobile and share. Accept a request to reserve it and create the proforma payment link, then share the link or record the payment yourself.</p>
    {requests.error && <p role="alert">{requests.error}</p>}
    {open.length === 0 && <p className="mt-2 text-sm">No new requests.</p>}
    {open.map(row => <div key={row.uuid} className="mt-3 border-t pt-3 text-sm">
      <p className="font-medium">{row.sponsor_name} · {row.sponsor_phone}</p>
      <p>{row.item}{row.event_date ? ` · ${new Date(row.event_date).toLocaleDateString('en-IN')}` : ''} · {row.share_percent === 50 ? 'Half share' : 'Full share'}{row.price ? ` · ₹${row.price}` : ''}</p>
      {write && <div className="mt-1 flex flex-wrap gap-3">
        <EntryForm label="Accept and create payment link" path={`${base}/sponsorship-requests/${row.uuid}/accept`}
          fields={row.price ? [] : [optional('amount', 'Agreed amount (₹)', { type: 'number', min: 0, step: '0.01' })]} after={reload}/>
        <EntryForm label="Dismiss" path={`${base}/sponsorship-requests/${row.uuid}/dismiss`} fields={[]} confirmation="Dismiss this request?" after={reload}/>
      </div>}
    </div>)}
    {rows.filter(row => row.status === 'accepted' && row.pledge?.invoice?.pay_url).slice(0, 10).map(row => <p key={row.uuid} className="mt-2 text-sm">
      {row.sponsor_name}: <Link className="underline" href={row.pledge.invoice.pay_url}>payment link</Link></p>)}
  </div>
}

function MovementHistory({ path, refreshKey }) {
  const history = useResource(`${path}/movements?r=${refreshKey}`)
  const rows = Array.isArray(history.value) ? history.value : []
  return <div className="card my-3 overflow-x-auto p-4"><h3 className="font-semibold">Material movement history</h3>
    {history.loading && <p role="status">Loading…</p>}
    {history.error && <p role="alert">{history.error}</p>}
    {!history.loading && rows.length === 0 && <p className="text-sm">No material received or issued yet.</p>}
    {rows.length > 0 && <table className="mt-2 w-full text-left text-sm"><thead><tr>
      {['Date', 'Material', 'Movement', 'Quantity', 'Donor / issued to', 'Entered by'].map(label => <th key={label} className="p-2" scope="col">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.uuid} className="border-t">
      <td className="p-2">{new Date(row.date).toLocaleDateString('en-IN')}</td>
      <td className="p-2">{row.item}</td>
      <td className="p-2">{row.kind === 'in' ? 'Received' : row.kind === 'out' ? 'Issued' : 'Adjusted'}</td>
      <td className="p-2 tabular-nums">{row.quantity} {row.unit}</td>
      <td className="p-2">{row.kind === 'in' ? row.donor_name || '—' : [row.issued_to, row.department].filter(Boolean).join(' · ') || '—'}</td>
      <td className="p-2">{row.entered_by || '—'}<span className="block text-xs text-stone-600">{row.entered_at ? new Date(row.entered_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span></td>
    </tr>)}</tbody></table>}
  </div>
}

function Reports({ base, book }) {
  const [report, setReport] = useState('reports/day-book')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  const position = report === 'reports/position'
  const dated = report.startsWith('reports/') || report === 'statements/income-expenditure'
  const invalidRange = dated && !position && from && to && from > to
  const params = new URLSearchParams()
  if (dated && !position && from) params.set('from', from)
  if (dated && to) params.set('to', to)
  const preview = useResource(invalidRange ? null : `${base}/${report}?${params}`)
  const summary = useResource(!invalidRange && report === 'reports/day-book' ? `${base}/reports/head-summary?${params}` : null)
  const data = preview.value
  const totals = data?.totals || summary.value?.totals
  const count = Array.isArray(data) ? data.length : data?.rows?.length
  const reports = [
    ['reports/day-book', 'Day book'], ['reports/head-summary', 'Head summary'], ['reports/position', 'Cash and bank position'],
    ['statements/income-expenditure', 'Income and expenditure'], ['statements/receivables', 'Receivables'],
    ['statements/payables', 'Payables'], ['statements/sponsors', 'Sponsor list'], ['statements/stock', 'Stock register'],
  ]
  async function download(format) {
    setError('')
    const query = new URLSearchParams(params)
    query.set('export', format)
    try { await staffDownload(`${base}/${report}?${query}`, `${book.code}-${report.split('/').at(-1)}.${format}`) }
    catch (error) { setError(error.message) }
  }
  return <div className="card p-4">
    <label className="flex flex-wrap items-center gap-3">Report <select className="input max-w-xs" value={report} onChange={event => setReport(event.target.value)}>
      {reports.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {dated && <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {!position && <label className="text-sm">From<input type="date" className="input" value={from} onChange={event => setFrom(event.target.value)}/></label>}
      <label className="text-sm">{position ? 'As of' : 'To'}<input type="date" className="input" value={to} onChange={event => setTo(event.target.value)}/></label>
    </div>}
    {invalidRange && <p role="alert">The end date must be on or after the start date.</p>}
    {preview.loading && <p role="status" className="mt-3 text-sm">Loading report preview…</p>}
    {data && <div className="mt-3 grid gap-2 rounded-xl bg-stone-50 p-3 text-sm sm:grid-cols-3">
      {count !== undefined && <p>Records: <strong>{count}</strong></p>}
      {totals && Object.entries(totals).map(([key, value]) => <p className="capitalize" key={key}>{key}: <strong>{money(value)}</strong></p>)}
      {data.total_due != null && <p>Total due: <strong>{money(data.total_due)}</strong></p>}
      {data.accounts?.map(account => <p key={account.code}>{account.name}: <strong>{money(account.closing)}</strong></p>)}
    </div>}
    {report === 'reports/day-book' && Array.isArray(data) && data.length > 0 && <div className="mt-3 overflow-x-auto rounded-xl bg-stone-50 p-3 text-sm">
      <table className="w-full text-left"><thead><tr><th className="p-1"></th>{['Cash', 'Bank', 'CA', 'Online'].map(label => <th key={label} className="p-1 text-right">{label}</th>)}</tr></thead>
        <tbody>{['income', 'expense'].map(kind => <tr key={kind}><th scope="row" className="p-1 capitalize">{kind}</th>
          {['cash', 'bank', 'ca', 'other'].map(account => <td key={account} className="p-1 text-right tabular-nums">{money(data.reduce((sum, row) => sum + Number(row[kind][account]), 0))}</td>)}</tr>)}</tbody></table>
      <p className="mt-1 text-xs text-stone-600">Online = money held by TempleAddress from online bookings and donations.</p>
    </div>}
    <div className="mt-3 flex flex-wrap gap-3">
      <button className="btn-p" disabled={Boolean(invalidRange)} onClick={() => download('xlsx')}>Download Excel</button>
      <button className="btn-g" disabled={Boolean(invalidRange)} onClick={() => download('pdf')}>Download PDF (Malayalam)</button>
    </div>
    {(error || preview.error || summary.error) && <p role="alert">{error || preview.error || summary.error}</p>}
  </div>
}

function CloseBook({ committee, book, after }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (book.status !== 'open') return <p className="text-sm">This event book is closed{book.closed_at ? ` (${new Date(book.closed_at).toLocaleDateString('en-IN')})` : ''}. Records are read-only.</p>
  if (!['committee_admin', 'treasurer'].includes(committee.role)) return null
  async function close() {
    if (!window.confirm(`Close “${book.name}”? No further entries, bills or receipts can be added to this book. This cannot be undone here.`)) return
    setBusy(true)
    setError('')
    try {
      await clientApi(`committee/books/${book.uuid}/close`, { method: 'POST' })
      after?.()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return <details className="card p-4"><summary>Close this event book</summary>
    <p className="my-2 text-sm">Close the book after the festival accounts are final. Post or discard all draft entries first.</p>
    <button className="btn-g" onClick={close} disabled={busy}>{busy ? 'Closing…' : 'Close event book'}</button>
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
  </details>
}

const importKinds = [['day-book', 'Day Book sheet (income and expense entries)'], ['budget', 'Budget sheet'], ['sponsorship', 'Programme / sponsorship sheet']]

function ImportResult({ result }) {
  if (!result) return null
  const errors = Array.isArray(result.errors) ? result.errors : []
  const counts = Object.entries(result).filter(([key, value]) => key !== 'errors' && (typeof value === 'number' || Array.isArray(value)))
  return <div className="mt-3 grid gap-2 text-sm">
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">{counts.map(([key, value]) => <div key={key}>
      <dt className="capitalize text-stone-600">{key.replaceAll('_', ' ')}</dt>
      <dd className="font-semibold">{Array.isArray(value) ? (value.length ? value.join(', ') : '—') : value}</dd>
    </div>)}</dl>
    {errors.length > 0 && <div role="alert"><p className="font-semibold text-red-800">{errors.length} row{errors.length === 1 ? '' : 's'} could not be imported</p>
      <ul className="list-disc pl-5">{errors.slice(0, 200).map((error, i) => <li key={i}>{error}</li>)}</ul></div>}
  </div>
}

function WorkbookImport({ base, book }) {
  const [file, setFile] = useState(null)
  const [sheets, setSheets] = useState([])
  const [kind, setKind] = useState('day-book')
  const [sheet, setSheet] = useState('')
  const [account, setAccount] = useState('CASH')
  const [preview, setPreview] = useState(null)
  const [done, setDone] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send(extra) {
    const body = new FormData()
    body.append('file', file)
    for (const [key, value] of Object.entries(extra)) body.append(key, value)
    return clientApi(`${base}/import`, { method: 'POST', body })
  }
  async function run(step) {
    setBusy(true)
    setError('')
    try {
      if (step === 'sheets') {
        const result = await send({})
        setSheets(result.sheets || [])
        setSheet(result.sheets?.[0] || '')
        setPreview(null)
        setDone(null)
      } else {
        const result = await send({ kind, sheet, account, dry_run: step === 'preview' ? 'true' : 'false' })
        if (step === 'preview') { setPreview(result); setDone(null) } else { setDone(result); setPreview(null) }
      }
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return <div className="card grid gap-3 p-4">
    <p className="text-sm">Upload the committee Excel workbook for <strong>{book.name}</strong>. Preview first: nothing is saved until you import. Importing the same sheet again never duplicates entries.</p>
    <p className="text-sm"><a className="btn-g inline-flex" href="/templates/committee-import-sample.xlsx" download>Download sample workbook</a>
      <span className="ml-2 text-stone-600">Has ready-to-fill sheets for Day Book, Budget, Programme and Pooja packages.</span></p>
    <label className="grid gap-1 text-sm font-medium">Workbook (.xlsx)
      <input className="input" type="file" accept=".xlsx,.xlsm" onChange={event => { setFile(event.target.files?.[0] || null); setSheets([]); setPreview(null); setDone(null) }}/>
    </label>
    <div><button className="btn-g" disabled={!file || busy} onClick={() => run('sheets')}>{busy && !sheets.length ? 'Reading…' : 'Read sheets'}</button></div>
    {sheets.length > 0 && <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">What to import<select className="input" value={kind} onChange={event => { setKind(event.target.value); setPreview(null) }}>
        {importKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm font-medium">Sheet<select className="input" value={sheet} onChange={event => { setSheet(event.target.value); setPreview(null) }}>
        {sheets.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
      {kind === 'day-book' && <label className="grid gap-1 text-sm font-medium">Account for Debit / Credit columns
        <input className="input" value={account} maxLength={20} onChange={event => { setAccount(event.target.value.toUpperCase()); setPreview(null) }}/>
      </label>}
    </div>}
    {sheets.length > 0 && <div className="flex flex-wrap gap-3">
      <button className="btn-g" disabled={busy || !sheet} onClick={() => run('preview')}>{busy ? 'Working…' : 'Preview import'}</button>
      <button className="btn-p" disabled={busy || !preview} onClick={() => run('commit')}>Import now</button>
    </div>}
    {preview && <div><h3 className="font-semibold">Preview (not saved)</h3><ImportResult result={preview.result}/></div>}
    {done && <div role="status"><h3 className="font-semibold">Imported</h3><ImportResult result={done.result}/></div>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  </div>
}

function BookWorkspace({ committee, book, section }) {
  const root = `committee/committees/${committee.listing_uuid}`
  const base = `committee/books/${book.uuid}`
  const { role } = committee
  const configure = book.status === 'open' && ['committee_admin', 'treasurer'].includes(role)
  const write = book.status === 'open' && ['committee_admin', 'treasurer', 'accountant'].includes(role)
  const collect = write || (book.status === 'open' && role === 'collector')
  const needsHeads = ['Income', 'Token books', 'Invoices', 'Expenses', 'Sponsorships', 'Budget'].includes(section)
  const heads = useResource(needsHeads && role !== 'collector' ? `${base}/heads` : null)
  const members = useResource(section === 'Token books' || (section === 'Donated stock' && write) ? `${root}/members` : null)
  const accounts = useResource(section === 'Income' ? `${base}/accounts` : null)
  const source = committeeSections.includes(section) ? root : base
  const path = sections[section] && `${source}/${sections[section]}`
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({})
  const paged = ['Income', 'Invoices', 'Expenses'].includes(section)
  const query = new URLSearchParams(section === 'Income' ? { kind: 'income' } : {})
  for (const [key, value] of Object.entries(filters)) {
    if (Array.isArray(value)) value.forEach(item => query.append(key, item))
    else if (value) query.set(key, value)
  }
  const exportQuery = query.toString()
  if (paged) query.set('page', String(page))
  const data = useResource(paged ? `${path}?${query}` : path)
  const pending = useResource(section === 'Collections' ? `${base}/reports/pending-cash` : null)
  const budgetSummary = useResource(section === 'Budget' ? `${base}/reports/head-summary` : null)
  const partyOptions = useResource(section === 'Expenses' && write ? `${root}/parties?kind=vendor` : null)
  const records = Array.isArray(data.value) ? data.value : data.value?.results || []
  const summaryByHead = new Map([...(budgetSummary.value?.income || []), ...(budgetSummary.value?.expense || [])].map(row => [row.head_uuid, row]))
  const rows = section === 'Budget' ? records.map(row => ({
    ...row, budget: row.amount, actual: summaryByHead.get(row.head_uuid)?.actual, variance: summaryByHead.get(row.head_uuid)?.variance,
  })) : records
  const refresh = () => { data.reload(); heads.reload(); pending.reload(); budgetSummary.reload() }
  const form = (label, fields, options = {}) => <EntryForm label={label} path={path} fields={fields} after={refresh} {...options}/>
  const head = kind => field('head_uuid', kind === 'income' ? 'Income head' : 'Expense head', {
    options: named((heads.value || []).filter(item => item.kind === kind && item.is_active), 'name_en'),
  })
  const person = field('name', 'Name', { maxLength: 160 })
  const english = field('name_en', 'Name in English', { maxLength: 120 })
  const malayalam = optional('name_ml', 'Name in Malayalam', { maxLength: 120 })
  const memberOptions = named((members.value || []).filter(row => row.is_active))
  const payLink = row => row.pay_url || row.invoice?.pay_url
  const [downloadError, setDownloadError] = useState('')
  const editableActions = (row) => {
    if (section === 'Collections' && configure && row.status === 'submitted') return <>
      {row.mismatch && <p className="text-red-800">Declared minus recorded: {money(Number(row.declared_total) - Number(row.recorded_total))}</p>}
      {form('Confirm handover', row.mismatch ? [field('note', 'Reason for accepting the difference', { maxLength: 255 })] : [], {
        path: `${path}/${row.uuid}/confirm`, confirmation: 'Confirm this handover in the committee accounts?',
      })}
      {form('Reject handover', [field('note', 'Reason', { maxLength: 255 })], { path: `${path}/${row.uuid}/reject` })}
    </>
    if (section === 'Members' && role === 'committee_admin' && row.is_active) return <>{form('Update role', [
      field('role', 'Role', { options: choices(roles), initial: row.role }),
    ], { method: 'PATCH', path: `${path}/${row.uuid}` })}
      <details><summary>Membership options</summary>{form('End membership', [field('reason', 'Reason', { maxLength: 255 })], {
        method: 'PATCH', path: `${path}/${row.uuid}`, transform: values => ({ ...values, end: true }),
        confirmation: `End membership for ${row.name} and revoke their field sessions?`,
      })}</details>
    </>
    if (section === 'Heads' && configure) return <details><summary>Edit head</summary>{form('Save head', [
      { ...english, initial: row.name_en }, { ...malayalam, initial: row.name_ml }, optional('default_amount', 'Default amount', { type: 'number', min: 0, step: '0.01', initial: row.default_amount }),
    ], { method: 'PATCH', path: `${path}/${row.uuid}`, transform: values => ({ name_ml: '', default_amount: null, ...values }) })}</details>
    if (section === 'Income' && configure && row.status === 'posted' && row.source_type === 'manual' && !row.reverses && !row.reversed_by) return <details><summary>Reverse entry</summary>{form('Reverse entry', [
      field('reason', 'Reason'),
    ], { path: `${path}/${row.uuid}/reverse` })}</details>
    if (section === 'Invoices' || section === 'Expenses') {
      const due = Number(row.balance ?? row.due)
      return <>
        {payLink(row) && <Link className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-orange-800 underline underline-offset-2 hover:bg-orange-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-700" href={payLink(row)}>View pay link or receipts <ExternalLink size={14} aria-hidden="true"/></Link>}
        {section === 'Invoices' && write && row.party_phone && ['issued', 'partially_paid', 'paid'].includes(row.status) &&
          <details className="group"><ActionSummary>Send to donor</ActionSummary>{form(row.status === 'paid' ? 'Queue receipt link' : 'Queue payment link', [], {
            path: `${path}/${row.uuid}/resend`, confirmation: 'Send this link to the donor using the configured notification channels?',
          })}</details>}
        {configure && row.status !== 'draft' && <PaymentHistory key={`${row.uuid}:${row.paid}`} path={`${path}/${row.uuid}`} after={refresh}/>}
        {row.has_attachment && <button className="btn-g" onClick={() => {
          setDownloadError('')
          staffDownload(`${path}/${row.uuid}?attachment=true`, `${row.number}-bill-photo`).catch(error => setDownloadError(error.message))
        }}>Download bill photo</button>}
        {write && due > 0 && !['cancelled', 'draft'].includes(row.status) && <details className="group"><ActionSummary>Record payment</ActionSummary>{form('Save payment', [
          { ...paymentFields[0], max: due }, ...paymentFields.slice(1),
        ], { path: `${path}/${row.uuid}/payments`, idempotent: true, compact: true })}</details>}
      </>
    }
    if (section === 'Sponsorships') return <div className="space-y-2">
      {configure && <details><summary>Edit public programme details</summary>{form('Save programme details', [
        { ...english, initial: row.name_en }, { ...malayalam, initial: row.name_ml },
        optional('event_date', 'Festival day', { type: 'date', initial: row.event_date }),
        optional('time_text', 'Programme time', { initial: row.time_text }),
        field('is_public', 'Publish on festival page', { options: [['true', 'Yes'], ['false', 'No']], initial: String(row.is_public) }),
      ], { method: 'PATCH', path: `${path}/${row.uuid}`, transform: values => ({ name_ml: '', event_date: null, time_text: '', ...values }) })}</details>}
      {collect && !row.sold_out && row.is_active !== false && <details><summary>Record programme sponsorship</summary>{form('Save programme sponsorship', [
      field('sponsor_name', 'Sponsor display name', { maxLength: 160 }), optional('sponsor_phone', 'Mobile number', { type: 'tel' }),
      field('share_percent', 'Share', { options: [[100, 'Full'], [50, 'Half']].filter(([value]) => value === 100 ? row.free_full : row.free_half), initial: row.free_full ? '100' : '50' }),
      ...(row.price == null ? [amount()] : []),
    ], { path: `${base}/programme-reservations`, transform: values => ({ ...values, item_uuid: row.uuid }), idempotent: true,
      after: reservation => { refresh(); if (payLink(reservation)) setPledgeLink(payLink(reservation)) },
    })}</details>}
    </div>
    if (section === 'Token books' && configure) return <details><summary>Reissue or close</summary>{form('Save token book', [
      optional('issued_to_uuid', 'Reissue to (blank keeps the current collector)', { options: memberOptions }),
      field('status', 'Status', { options: tokenBookStatuses, initial: row.status }), optional('notes', 'Note', { maxLength: 255, initial: row.notes || '' }),
    ], { method: 'PATCH', path: `${path}/${row.uuid}` })}</details>
    if (section === 'Field sessions' && row.active) return form('Revoke session', [], { path: `${path}/${row.uuid}/revoke` })
    if (section === 'Programme Reservations') return <>
      {payLink(row) && <Link className="underline" href={payLink(row)}>View pay link</Link>}
      {write && ['held', 'confirmed'].includes(row.status) && Number(row.invoice?.paid || 0) === 0 && <details><summary>Reservation options</summary>
        {form('Cancel reservation', [field('reason', 'Reason', { maxLength: 255 })], {
          path: `${path}/${row.uuid}/cancel`, confirmation: 'Cancel this programme reservation and release its share?',
        })}</details>}
    </>
    return null
  }
  const [pledgeLink, setPledgeLink] = useState('')
  const [filterError, setFilterError] = useState('')

  if (section === 'Reports') return <Reports base={base} book={book}/>
  if (section === 'Import') return <WorkbookImport base={base} book={book}/>
  return <>
    {section === 'Heads' && <p className="text-sm text-stone-700">Categories determine where receipts and expenses appear in the reports.</p>}
    {section === 'Token books' && configure && !data.loading && !data.error && !rows.some(row => row.status === 'issued') && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">No token book is issued. Choose a collector, receipt range, and default income category below.</p>}
    {section === 'Members' && role === 'committee_admin' && form('Add committee member', [
      person, field('mobile_e164', 'Mobile with country code', { type: 'tel', placeholder: '+91…' }), field('role', 'Role', { options: choices(roles) }), optional('department', 'Department'),
    ])}
    {section === 'Payees' && book.status === 'open' && role === 'committee_admin' && form('Add payee', [
      person, optional('phone', 'Phone', { type: 'tel' }),
    ], { transform: values => ({ ...values, kind: 'vendor' }) })}
    {section === 'Heads' && configure && form('Add head', [
      field('kind', 'Type', { options: choices(['income', 'expense']) }), english, malayalam, optional('group', 'Group'),
    ])}
    {section === 'Income' && write && form('Record income', [
      head('income'), field('account_code', 'Account', { options: (accounts.value || []).filter(row => row.is_active).map(row => [row.code, row.name]) }),
      amount(), optional('entry_date', 'Date', { type: 'date' }), optional('party_name', 'Received from'), optional('particulars', 'Note'),
    ], { idempotent: true, transform: values => ({ ...values, kind: 'income', post: true }) })}
    {section === 'Token books' && configure && form('Issue token book', [
      field('code', 'Book code'), field('receipt_from', 'First receipt', { type: 'number', min: 1 }),
      field('receipt_to', 'Last receipt', { type: 'number', min: 1 }), field('issued_to_uuid', 'Collector', { options: memberOptions }), head('income'),
      optional('allowed_head_uuids', 'Items this book may collect (hold Ctrl to pick several; blank = all)', { multiple: true, options: named((heads.value || []).filter(item => item.kind === 'income' && item.is_active), 'name_en') }),
    ], { transform: ({ head_uuid, ...values }) => ({ ...values, default_head_uuid: head_uuid }) })}
    {section === 'Budget' && configure && form('Save budget line', [
      field('head_uuid', 'Head', { options: (heads.value || []).filter(item => item.is_active).map(item => [item.uuid, `${item.kind === 'income' ? 'Income' : 'Expense'} · ${item.name_ml || item.name_en}`]) }),
      amount('amount', 'Budget amount (₹)'), optional('previous_actual', 'Last year actual (₹)', { type: 'number', min: 0, step: '0.01' }), optional('note', 'Note', { maxLength: 255 }),
    ])}
    {section === 'Field sessions' && <p className="text-sm">Collectors stay signed in on their phone for 60 days. Revoke a session if a phone is lost or a collector leaves; they must sign in again with an OTP.</p>}
    {section === 'Invoices' && write && form('Issue proforma invoice', [
      head('income'), field('party_name', 'Payer name'), optional('party_phone', 'Mobile number', { type: 'tel' }),
      field('description', 'Description'), amount(),
    ], { transform: ({ amount: unit_price, description, ...values }) => ({ ...values, lines: [{ description, unit_price }] }) })}
    {section === 'Expenses' && write && form('Record expense', [
      head('expense'), optional('party_uuid', 'Saved payee', { options: named(partyOptions.value?.results || partyOptions.value || []) }),
      optional('payee_name', 'New payee name'), amount(), optional('bill_date', 'Date', { type: 'date' }),
      optional('description', 'Note'), optional('attachment', 'Bill photo', { type: 'file', accept: 'image/*' }),
    ])}
    {section === 'Donated stock' && collect && <>
      {form('Add material', [english, malayalam, field('unit', 'Unit', { placeholder: 'kg, litre, pieces…' })])}
      {form('Record material movement', [
        field('item_uuid', 'Material', { options: named(rows, 'name_en') }),
        field('kind', 'Movement', { options: [['in', 'Received'], ...(write ? [['out', 'Issued']] : [])], initial: 'in' }),
        field('quantity', 'Quantity', { type: 'number', min: '0.001', step: '0.001' }),
        optional('donor_name', 'Donor', { when: { kind: 'in' } }), optional('donor_phone', 'Donor mobile', { type: 'tel', when: { kind: 'in' } }),
        ...(write ? [optional('department', 'Department (required when issuing)', { when: { kind: 'out' } })] : []),
      ], { path: `${path}/movements`, idempotent: true })}
      <MovementHistory path={path} refreshKey={rows.map(row => `${row.received}:${row.issued}`).join('-')}/>
    </>}
    {section === 'Sponsorships' && configure && form('Add programme sponsorship', [
      field('code', 'Item code'), english, malayalam, head('income'), amount('price', 'Full share price (₹)'),
      field('category', 'Type', { options: choices(['day_sponsor', 'programme_slot', 'elephant', 'annadanam', 'kanji', 'brochure_page', 'led_wall', 'pooja_package', 'custom']) }),
      optional('event_date', 'Festival day', { type: 'date' }), optional('time_text', 'Programme time'),
      field('total_units', 'Number of full shares', { type: 'number', min: 1, initial: '1' }),
      field('allow_half', 'Allow half shares', { options: [['true', 'Yes'], ['false', 'No']], initial: 'true' }),
      field('is_public', 'Publish on festival page', { options: [['true', 'Yes'], ['false', 'No']], initial: 'true' }),
    ])}
    {section === 'Sponsorships' && configure && <details className="card p-4"><summary className="font-semibold">Add the same sponsorship for several days</summary>
      <p className="my-2 text-sm">Creates one item per day, e.g. “Annadanam” for every day of the festival. Item codes become the prefix plus the date.</p>
      {form('Create for each day', [
        field('code', 'Code prefix', { placeholder: 'ANN' }), english, malayalam, head('income'), amount('price', 'Full share price (₹)'),
        field('category', 'Type', { options: choices(['day_sponsor', 'programme_slot', 'elephant', 'annadanam', 'kanji', 'brochure_page', 'led_wall', 'pooja_package', 'custom']) }),
        field('start_date', 'First day', { type: 'date' }), field('end_date', 'Last day', { type: 'date' }),
        optional('time_text', 'Programme time'),
        field('total_units', 'Number of full shares per day', { type: 'number', min: 1, initial: '1' }),
        field('allow_half', 'Allow half shares', { options: [['true', 'Yes'], ['false', 'No']], initial: 'true' }),
        field('is_public', 'Publish on festival page', { options: [['true', 'Yes'], ['false', 'No']], initial: 'true' }),
      ], { path: `${path}/range` })}
    </details>}
    {section === 'Sponsorships' && collect && <SponsorshipRequests base={base} write={collect} after={refresh}/>}
    {section === 'Sponsorships' && pledgeLink && <Link className="underline" href={pledgeLink}>Open the programme payment link</Link>}
    {section === 'Collections' && Array.isArray(pending.value) && <div className="card p-4"><h3 className="font-semibold">Pending cash</h3>
      {pending.value.length === 0 && <p>No cash awaiting handover.</p>}
      {pending.value.map(row => <div key={row.member_uuid} className="mt-3 border-t pt-3 text-sm">
        <p className={row.days_held > 5 ? 'font-semibold text-red-800' : 'font-semibold'}>{row.member}{row.days_held > 0 && ` · ${row.days_held} days held`}</p>
        <dl className="mt-1 grid gap-2 sm:grid-cols-3">
          <div><dt>Held</dt><dd className="font-semibold tabular-nums">{money(row.pending)}</dd></div>
          <div><dt>Awaiting confirmation</dt><dd className="font-semibold tabular-nums">{money(row.awaiting_confirmation)}</dd></div>
          <div><dt>Confirmed</dt><dd className="font-semibold tabular-nums">{money(row.remitted)}</dd></div>
        </dl>
      </div>)}
    </div>}
    {paged && <form className="card my-3 grid gap-3 p-4" aria-label={`Filter ${section.toLowerCase()}`} onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const values = Object.fromEntries(data)
      if (section === 'Invoices') values.status = data.getAll('status')
      if (values.from && values.to && values.from > values.to) {
        setFilterError('The end date must be on or after the start date.')
        return
      }
      setFilterError('')
      setFilters({ ...values, q: values.q.trim() })
      setPage(1)
    }} onReset={() => { setFilterError(''); setFilters({}); setPage(1) }}>
      <div className={section === 'Invoices' ? 'flex flex-wrap items-end gap-3' : 'grid gap-3 sm:grid-cols-2'}>
        <label className={section === 'Invoices' ? 'min-w-0 flex-1 basis-64 text-sm' : 'text-sm'}>Search<input type="search" name="q" className="input" placeholder={section === 'Income' ? 'Name, receipt, reference or note' : 'Name or record number'}/></label>
        {section === 'Invoices' && <details className="relative">
          <summary className="btn-g inline-flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden"><Filter size={16} aria-hidden="true"/> Payment status <ChevronDown size={14} aria-hidden="true"/></summary>
          <fieldset className="absolute right-0 z-20 mt-2 grid w-52 gap-1 rounded-xl border border-stone-200 bg-white p-2 shadow-lg">
            <legend className="sr-only">Payment status</legend>
            {[['paid', 'Completely paid'], ['partially_paid', 'Partially paid'], ['issued', 'Not paid']].map(([value, label]) =>
              <label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-stone-50"><input type="checkbox" name="status" value={value}/>{label}</label>
            )}
          </fieldset>
        </details>}
        {section === 'Invoices' && <><button className="btn-p">Apply</button><button type="reset" className="btn-g">Clear</button></>}
        {section === 'Income' && <>
          <label className="text-sm">Income category<select className="input" name="head"><option value="">All categories</option>{heads.value?.filter(item => item.kind === 'income').map(item => <option key={item.uuid} value={item.uuid}>{item.name_en}</option>)}</select></label>
          <label className="text-sm">From<input type="date" name="from" className="input"/></label>
          <label className="text-sm">To<input type="date" name="to" className="input"/></label>
        </>}
      </div>
      {filterError && <p role="alert" className="text-sm text-red-800">{filterError}</p>}
      {section !== 'Invoices' && <div className="flex flex-wrap gap-2">
        <button className="btn-p">Apply filters</button><button type="reset" className="btn-g">Clear filters</button>
        {section === 'Income' && <button type="button" className="btn-g" onClick={() => {
          setDownloadError('')
          staffDownload(`${path}?${exportQuery}&export=xlsx`, `${book.code}-income.xlsx`).catch(error => setDownloadError(error.message))
        }}>Download filtered income</button>}
      </div>}
    </form>}
    {[data.error, heads.error, accounts.error, members.error, pending.error, partyOptions.error, budgetSummary.error, downloadError].filter(Boolean).map((error, i) => <p key={i} role="alert" className="text-red-800">{error}</p>)}
    {data.loading && !data.value ? <p role="status">Loading records…</p> : !data.error && <Register name={section} rows={rows} actions={['Heads', 'Income', 'Collections', 'Members', 'Invoices', 'Expenses', 'Sponsorships', 'Programme Reservations', 'Token books', 'Field sessions'].includes(section) ? editableActions : null}/>}
    {paged && (data.value?.count != null || page > 1) && <nav aria-label={`${section} pages`} className="flex flex-wrap items-center gap-3 py-2">
      <button className="btn-g" disabled={page === 1 || data.loading} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="text-sm">Page {page}{data.value?.count != null && ` · ${data.value.count} records`}</span>
      <button className="btn-g" disabled={!data.value?.next || data.loading} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </>
}

export default function CommitteeWorkspace({ embedded = false, listingUuid = '' }) {
  const committees = useResource('committee/committees')
  const [festival, setFestival] = useState('')
  const [eventBook, setEventBook] = useState('')
  const [currentSection, setSection] = useState('')
  const committee = committees.value?.find(item => item.listing_uuid === (festival || listingUuid)) || committees.value?.[0]
  const book = committee?.books.find(item => item.uuid === eventBook) || committee?.books[0]
  const available = committee?.role === 'collector' ? collectorSections : Object.keys(sections).filter(item =>
    (!configureSections.includes(item) || (book?.status === 'open' && ['committee_admin', 'treasurer'].includes(committee?.role)))
    && (!adminSections.includes(item) || committee?.role === 'committee_admin'))
  const section = available.includes(currentSection) ? currentSection : available[0]
  const Container = embedded ? 'div' : 'main'
  const workspace = <Container className="mx-auto w-full max-w-6xl space-y-4 px-4 py-8">
    <h1 className="text-3xl font-semibold">Festival committee workspace</h1>
    <div className="flex flex-wrap gap-3"><Link className="btn-g" href={book?.status === 'open' ? `/festival/committee/field?book=${book.uuid}&tab=collect` : '/festival/committee/field'}>Mobile field entry</Link>
      {book && available.includes('Reports') && <button type="button" className="btn-p" onClick={() => setSection('Reports')}>Day Book · daily income &amp; expense</button>}</div>
    {committees.loading && !committee && <p role="status">Loading festivals…</p>}
    {committees.error && <p role="alert">{committees.error} <Link className="underline" href="/login?next=%2Ffestival-admin%2Fcommittee">Sign in</Link></p>}
    {committees.value?.length === 0 && <p>Your account has no festival committee membership.</p>}
    {committee && <>
      <div className="z-10 grid gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-2 lg:sticky lg:top-16">
        <label>Festival<select className="input" value={committee.listing_uuid} onChange={event => { setFestival(event.target.value); setEventBook(''); setSection('') }}>
          {committees.value.map(item => <option value={item.listing_uuid} key={item.listing_uuid}>{item.name_en}</option>)}
        </select></label>
        <label>Event book<select className="input" value={book?.uuid || ''} onChange={event => setEventBook(event.target.value)}>
          {!book && <option value="">No event book yet</option>}
          {committee.books.map(item => <option value={item.uuid} key={item.uuid}>{item.name} · {item.year} · {item.status}</option>)}
        </select></label>
      </div>
      {['committee_admin', 'treasurer'].includes(committee.role) && <details className="card p-4" open={!book}><summary>Manage event books</summary>
        <EntryForm key={committee.listing_uuid} label="Create event book" path={`committee/committees/${committee.listing_uuid}/books`} fields={[
          field('code', 'Book code', { placeholder: 'POORAM-2027' }), field('name', 'Event book name'), optional('name_ml', 'Name in Malayalam'),
          field('year', 'Year', { type: 'number', min: 2000, max: 2100 }), optional('starts_on', 'Start date', { type: 'date' }),
          optional('ends_on', 'End date', { type: 'date' }), optional('template', 'Day Book head template', { options: choices(templates) }),
        ]} after={created => { setEventBook(created.uuid); committees.reload() }}/>
        {book?.status === 'open' && <div className="mt-3">
          {book.public_programme_sponsorships ? <p className="text-sm font-semibold">This event book supplies public programme sponsorships.</p> :
            <EntryForm key={book.uuid} label="Use this event book for public programme sponsorships"
              path={`committee/books/${book.uuid}/publish-programme-sponsorships`} fields={[]} after={committees.reload}
              confirmation="Use this event book on the festival’s public Programme Sponsorships tab?"/>}
        </div>}
        {book?.status === 'open' && <CloseBook committee={committee} book={book} after={committees.reload}/>}
      </details>}
      {book && <>
        <nav aria-label="Committee workspace sections" className="space-y-3">{Object.entries(sectionGroups).map(([group, items]) => {
          const visible = items.filter(item => available.includes(item))
          return visible.length > 0 && <div key={group} role="group" aria-label={group} className="grid items-baseline gap-2 sm:grid-cols-[6rem_1fr]">
            <span className="text-sm font-semibold text-stone-700">{group}</span>
            <div className="flex flex-wrap gap-2">{visible.map(item => <button type="button" key={item} aria-pressed={section === item}
              className={section === item ? 'btn-p' : 'btn-g'} onClick={() => setSection(item)}>{sectionLabel(item)}</button>)}</div>
          </div>
        })}</nav>
        {book.status !== 'open' && <CloseBook committee={committee} book={book} after={committees.reload}/>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{sectionLabel(section)}</h2>
          {section === 'Sponsorships' && <Link className="btn-g" href={`/festival/${committee.code}?tab=programme-sponsorships`}>View public programme sponsorships</Link>}
        </div>
        <BookWorkspace key={`${book.uuid}-${section}`} committee={committee} book={book} section={section}/>
      </>}
    </>}
  </Container>
  return embedded ? workspace : <PublicShell>{workspace}</PublicShell>
}
