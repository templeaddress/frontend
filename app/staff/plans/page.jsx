import { Suspense } from 'react'
import { SponsorsPlans } from '@/components/phase1/StaffAdmin'
export const metadata = { title: 'Plans & Advertising' }
export default function Page() { return <Suspense fallback={null}><SponsorsPlans/></Suspense> }
