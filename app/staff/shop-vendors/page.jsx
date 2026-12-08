import { Suspense } from 'react'
import ShopVendors from '@/components/phase1/ShopVendors'
export const metadata = { title: 'Shop vendors' }
export default function Page() { return <Suspense fallback={null}><ShopVendors/></Suspense> }
