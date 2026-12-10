'use client'

import { OPEN_COOKIE_SETTINGS_EVENT } from '@/lib/analytics-config'

/** Reopens the analytics consent banner rendered by SiteAnalytics. */
export default function CookieSettingsButton({ className = '', children = 'Cookie settings' }) {
  return <button type="button" className={`cursor-pointer ${className}`} onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT))}>
    {children}
  </button>
}
