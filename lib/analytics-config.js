export const ANALYTICS_CONSENT_KEY = 'ta-analytics-consent'
export const OPEN_COOKIE_SETTINGS_EVENT = 'ta:open-cookie-settings'

/** Google Analytics runs only on the production build of the production site. */
export function analyticsMeasurementId() {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
  const enabled = process.env.NODE_ENV === 'production'
    && process.env.NEXT_PUBLIC_APP_ENV === 'production'
    && /^G-[A-Z0-9]+$/.test(measurementId ?? '')
  return enabled ? measurementId : null
}
