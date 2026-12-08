'use client'

import { useState } from 'react'
import { Field } from '@/components/ui'
import StaffListingPicker from './StaffListingPicker'
import VendorCatalogue from './VendorCatalogue'

export default function StaffPoojas() {
  const [listing, setListing] = useState(null)

  return <section className="space-y-4">
    <Field label="Temple or festival">
      <StaffListingPicker types={['temple', 'festival']} onChange={setListing}/>
    </Field>
    {listing && <VendorCatalogue key={listing.uuid} listing={listing} kind="poojas" defaultDailyCapacity={10}/>}
  </section>
}
