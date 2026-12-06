import { Field, Input } from '@/components/ui'

const states = [
  ["01", "Jammu and Kashmir"],
  ["02", "Himachal Pradesh"],
  ["03", "Punjab"],
  ["04", "Chandigarh"],
  ["05", "Uttarakhand"],
  ["06", "Haryana"],
  ["07", "Delhi"],
  ["08", "Rajasthan"],
  ["09", "Uttar Pradesh"],
  ["10", "Bihar"],
  ["11", "Sikkim"],
  ["12", "Arunachal Pradesh"],
  ["13", "Nagaland"],
  ["14", "Manipur"],
  ["15", "Mizoram"],
  ["16", "Tripura"],
  ["17", "Meghalaya"],
  ["18", "Assam"],
  ["19", "West Bengal"],
  ["20", "Jharkhand"],
  ["21", "Odisha"],
  ["22", "Chhattisgarh"],
  ["23", "Madhya Pradesh"],
  ["24", "Gujarat"],
  ["26", "Dadra and Nagar Haveli and Daman and Diu"],
  ["27", "Maharashtra"],
  ["29", "Karnataka"],
  ["30", "Goa"],
  ["31", "Lakshadweep"],
  ["32", "Kerala"],
  ["33", "Tamil Nadu"],
  ["34", "Puducherry"],
  ["35", "Andaman and Nicobar Islands"],
  ["36", "Telangana"],
  ["37", "Andhra Pradesh"],
  ["38", "Ladakh"],
]

export default function BillingFields({ value, onChange, showName = false, showAddress = true, showGstin = true, stateLabel = 'Billing state or union territory' }) {
  const change = (key, next) => onChange({ ...value, [key]: next })
  return <fieldset className="space-y-2">
    <legend className="mb-1 font-semibold">Invoice details</legend>
    {showName && <Field label="Billing name or organisation"><Input required value={value.name || ''} maxLength={160} onChange={e => change('name', e.target.value)}/></Field>}
    {showAddress && <Field label="Billing address"><Input required value={value.address || ''} maxLength={500} onChange={e => change('address', e.target.value)}/></Field>}
    <Field label={stateLabel}>
      <select className="input" required value={value.state || ''} onChange={e => change('state', e.target.value)}>
        <option value="">Select a state or union territory</option>
        {states.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </Field>
    {showGstin && <Field label="GSTIN (optional)"><Input value={value.gstin || ''} maxLength={15} onChange={e => change('gstin', e.target.value.toUpperCase())}/></Field>}
  </fieldset>
}
