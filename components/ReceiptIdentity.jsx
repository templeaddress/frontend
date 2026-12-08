'use client'

import { useState } from 'react'
import { Landmark } from 'lucide-react'
import { Logo } from '@/components/ui'
import PublicText from '@/components/PublicText'
import { API_ORIGIN } from '@/lib/api'

function ListingLogo({ src }) {
  const [failed, setFailed] = useState(false)
  return src && !failed
    ? <img className="max-h-20 max-w-[45%] object-contain object-right" src={src} alt="Listing logo" onError={() => setFailed(true)}/>
    : <span role="img" aria-label="Default temple avatar" className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-800"><Landmark size={32}/></span>
}

export default function ReceiptIdentity({ details, title, number, numberLabel = 'Receipt No:' }) {
  const logo = details.logo_id ? `${API_ORIGIN}/receipt-logos/${details.logo_id}` : ''
  const address = [details.address, ...['district', 'pincode'].map(key => details[key]).filter(part =>
    part && !details.address?.toLowerCase().includes(part.toLowerCase()))].filter(Boolean).join(', ')
  return <div className="min-w-0 break-words" style={{ borderLeft: `4px solid ${details.accent_color || '#a24a13'}`, paddingLeft: '1rem' }}>
    <div className="flex items-center justify-between gap-4"><Logo/><ListingLogo key={logo} src={logo}/></div>
    <h1 className="mt-3 font-semibold"><PublicText>{title}</PublicText></h1>
    {number && <p className="text-sm text-brown-600"><PublicText>{numberLabel}</PublicText> {number}</p>}
    <h2 className="mt-2 text-xl font-bold text-brown-900">{details.name_en || details.name_ml}</h2>
    {details.name_ml && details.name_en && details.name_ml !== details.name_en && <p lang="ml" className="font-semibold">{details.name_ml}</p>}
    <div className="mt-2 space-y-1 text-sm text-brown-700">
      {details.registration_number && <p><PublicText>Registration number</PublicText> <span className="font-semibold">{details.registration_number}</span></p>}
      {address && <p className="whitespace-pre-line">{address}</p>}
      {(details.phone || details.email) && <p className="flex flex-wrap gap-x-4">{details.phone && <span>{details.phone}</span>}{details.email && <span>{details.email}</span>}</p>}
    </div>
  </div>
}
