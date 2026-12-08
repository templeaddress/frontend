import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import PublicText from '@/components/PublicText'

export default function ListingReturnLink({ listing, prominent = false }) {
  let website
  try {
    const url = new URL(listing?.website)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) website = url.href
  } catch {
    // A missing or invalid website falls back to the platform home page.
  }

  const className = prominent
    ? 'btn min-h-[3.5rem] w-full gap-3 rounded-2xl bg-saffron-700 px-6 py-3 text-base text-white shadow-soft hover:bg-brown-800 sm:w-auto print:hidden'
    : 'btn-g print:hidden'
  if (!website) return <Link href="/" className={className}><PublicText>TempleAddress Home</PublicText>{prominent && <ArrowRight size={20} aria-hidden="true" />}</Link>
  const label = listing.listing_type === 'temple' ? 'Visit temple website'
    : listing.listing_type === 'festival' ? 'Visit festival website' : 'Official website'
  return <a href={website} className={className} rel="noreferrer"><PublicText>{label}</PublicText>{prominent && <ArrowUpRight size={20} aria-hidden="true" />}</a>
}
