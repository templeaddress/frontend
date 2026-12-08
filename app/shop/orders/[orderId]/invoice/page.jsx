'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { InvoiceDocument } from '@/components/phase1/SponsorInvoice'
import { PublicShell } from '@/components/ui'
import { clientApi, requireAuth } from '@/lib/client-api'

export default function ShopInvoice() {
  const { orderId } = useParams(), router = useRouter()
  const [invoice, setInvoice] = useState(null), [error, setError] = useState('')
  useEffect(() => {
    if (!requireAuth(router, `/shop/orders/${orderId}/invoice`)) return
    clientApi(`shop/me/orders/${orderId}/invoice`).then(setInvoice).catch(err => setError(err.message))
  }, [orderId, router])
  return <PublicShell><main className="mx-auto max-w-3xl space-y-5 px-4 py-10">
    <Link className="text-saffron-700 print:hidden" href="/shop/orders">Back to shop orders</Link>
    {invoice ? <InvoiceDocument invoice={invoice}/> : error ? <p role="alert">{error}</p> : <p role="status">Loading invoice…</p>}
  </main></PublicShell>
}
