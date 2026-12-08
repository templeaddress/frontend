// Form values → API body. Counter collection is on unless the user unticks it.
export function specialPoojaBody(form, { create = false, allowSchedule = false } = {}) {
  const body = {
    name_en: form.get('name_en'), name_ml: form.get('name_ml') || '', description_en: form.get('description_en') || '',
    price: form.get('price'), lead_time_hours: Number(form.get('lead_time_hours') || 0), default_capacity: Number(form.get('default_capacity') || 1),
    prasadam_details: {
      collection: form.get('collection') === 'on',
      home_delivery: { enabled: form.get('delivery_enabled') === 'on', charge: form.get('delivery_charge') || '0', timeframe: form.get('delivery_timeframe') || '',
        pincodes: String(form.get('delivery_pincodes') || '').split(/[\s,]+/).filter(Boolean) },
    },
  }
  if (create) Object.assign(body, { date: form.get('date'), start_time: form.get('start_time') })
  if (!create && allowSchedule && (form.get('date') || form.get('last_date') || form.get('start_time'))) {
    Object.assign(body, { date: form.get('date'), start_time: form.get('start_time') })
  }
  if ((create || allowSchedule) && form.get('last_date')) body.last_date = form.get('last_date')
  return body
}
