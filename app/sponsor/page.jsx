import { Suspense } from 'react'
import { PageIntro } from '@/lib/seo'
import { SponsorCheckout } from '@/components/phase1/Sponsor'
export const metadata = { title: 'TempleAddress Plans & Advertising', description: 'Buy a TempleAddress plan or fund a temple or festival listing with an advertising package.', alternates: { canonical: '/sponsor' } }
export default function Page() { return <Suspense fallback={<PageIntro title="TempleAddress Plans & Advertising" text="Buy a TempleAddress plan or fund a temple or festival listing with an advertising package."/>}><SponsorCheckout/></Suspense> }
