'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Script from 'next/script'
import { ANALYTICS_CONSENT_KEY as CONSENT_KEY, OPEN_COOKIE_SETTINGS_EVENT } from '@/lib/analytics-config'

const SITE_ORIGIN = 'https://templeaddress.com'
const PRODUCTION_HOSTS = ['templeaddress.com', 'www.templeaddress.com']
// GDPR-style opt-in jurisdictions (EEA, UK, Switzerland): analytics cookies wait for Accept.
// Everywhere else analytics runs on first visit, with a notice and a Decline option.
const OPT_IN_REGIONS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH']
const NO_ADS = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }
const CAMPAIGN_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid']
const publicPages = new Map([
  ['/', 'Home'],
  ['/temples', 'Temples'],
  ['/festival', 'Festivals'],
  ['/special', 'Special poojas'],
  ['/services', 'Services'],
  ['/about', 'About'],
  ['/download-app', 'Downloads'],
])
/** Detail URLs are reported as route patterns so ids and slugs never reach Google. */
/** @type {[RegExp, string, string][]} */
const detailPages = [
  [/^\/t\/[^/]+$/, '/t/[slug]', 'Temple detail'],
  [/^\/festival\/[^/]+$/, '/festival/[code]', 'Festival detail'],
  [/^\/service\/[^/]+$/, '/service/[id]', 'Service detail'],
  [/^\/special\/[^/]+$/, '/special/[id]', 'Special pooja detail'],
  [/^\/events\/[^/]+$/, '/events/[slug]', 'Event detail'],
]

/** @type {(...args: unknown[]) => void} */
const gtag = function () {
  const browser = /** @type {Window & {dataLayer?: IArguments[]}} */ (window)
  browser.dataLayer ||= []
  browser.dataLayer.push(arguments)
}

function storedChoice() {
  try {
    const choice = window.localStorage.getItem(CONSENT_KEY)
    return choice === 'granted' || choice === 'denied' ? choice : 'unset'
  } catch {
    return 'unset'
  }
}

function removeAnalyticsCookies() {
  const host = window.location.hostname
  const domains = ['', `; domain=${host}`, `; domain=.${host.replace(/^www\./, '')}`]
  for (const entry of document.cookie.split(';')) {
    const name = entry.split('=')[0].trim()
    if (!name.startsWith('_ga')) continue
    for (const domain of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`
  }
}

/** Keeps UTM tags for campaign attribution while dropping every other query parameter. */
function campaignQuery() {
  const current = new URLSearchParams(window.location.search)
  const kept = new URLSearchParams()
  for (const key of CAMPAIGN_PARAMS) if (current.has(key)) kept.set(key, current.get(key) ?? '')
  const query = kept.toString()
  return query ? `?${query}` : ''
}

/** External referrers are reduced to their origin; internal ones never expose private paths. */
function externalReferrer() {
  try {
    const referrer = new URL(document.referrer)
    return referrer.origin === window.location.origin ? `${SITE_ORIGIN}/` : `${referrer.origin}/`
  } catch {
    return null
  }
}

/** @param {{measurementId: string}} props */
export default function SiteAnalytics({ measurementId }) {
  const pathname = usePathname()
  const [choice, setChoice] = useState(/** @type {null | 'unset' | 'granted' | 'denied'} */ (null))
  const [productionHost, setProductionHost] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const initialized = useRef(false)
  const lastPath = useRef(/** @type {string | null} */ (null))
  const lastLocation = useRef(/** @type {string | null} */ (null))
  const disableKey = `ga-disable-${measurementId}`
  const detail = detailPages.find(([pattern]) => pattern.test(pathname || ''))
  const pageTitle = publicPages.get(pathname) || detail?.[2]
  const pagePath = detail?.[1] || pathname
  const measuring = productionHost && choice !== null && choice !== 'denied'

  useEffect(() => {
    setProductionHost(PRODUCTION_HOSTS.includes(window.location.hostname))
    setChoice(storedChoice())

    function syncChoice(event) {
      if (event.key !== CONSENT_KEY && event.key !== null) return
      setChoice(storedChoice())
    }
    function openSettings() { setSettingsOpen(true) }
    window.addEventListener('storage', syncChoice)
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, openSettings)
    return () => {
      window.removeEventListener('storage', syncChoice)
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, openSettings)
    }
  }, [])

  // Consent Mode v2: defaults are queued before gtag.js loads, so they apply to the first hit.
  useEffect(() => {
    if (!productionHost || choice === null) return
    if (choice === 'denied') {
      Reflect.set(window, disableKey, true)
      if (initialized.current) gtag('consent', 'update', { analytics_storage: 'denied', ...NO_ADS })
      removeAnalyticsCookies()
      lastPath.current = null
      return
    }

    Reflect.set(window, disableKey, false)
    if (!initialized.current) {
      gtag('consent', 'default', { analytics_storage: 'denied', ...NO_ADS, region: OPT_IN_REGIONS, wait_for_update: 500 })
      gtag('consent', 'default', { analytics_storage: 'granted', ...NO_ADS })
      gtag('js', new Date())
      gtag('config', measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      })
      initialized.current = true
    }
    if (choice === 'granted') gtag('consent', 'update', { analytics_storage: 'granted', ...NO_ADS })
  }, [choice, disableKey, measurementId, productionHost])

  useEffect(() => {
    if (!measuring || !initialized.current || !pageTitle || lastPath.current === pathname) return
    const pageLocation = `${new URL(pagePath, SITE_ORIGIN).href}${campaignQuery()}`
    const referrer = lastLocation.current || externalReferrer()
    gtag('event', 'page_view', {
      page_location: pageLocation,
      page_title: pageTitle,
      ...(referrer ? { page_referrer: referrer } : {}),
      send_to: measurementId,
    })
    lastPath.current = pathname
    lastLocation.current = pageLocation
  }, [measuring, measurementId, pagePath, pageTitle, pathname, choice])

  function selectChoice(next) {
    try { window.localStorage.setItem(CONSENT_KEY, next) } catch { /* Apply for this visit. */ }
    setChoice(next)
    setSettingsOpen(false)
  }

  if (!productionHost || choice === null) return null
  const showBanner = choice === 'unset' || settingsOpen

  return <>
    {measuring && <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      strategy="afterInteractive"
      referrerPolicy="no-referrer"
    />}
    {showBanner && <section
      role="region"
      aria-label="Cookie consent"
      className="fixed inset-x-3 bottom-3 z-50 rounded-2xl bg-white p-4 text-sm text-brown-900 shadow-soft ring-1 ring-brown-200 md:inset-x-auto md:bottom-6 md:right-6 md:max-w-md"
    >
      <h2 className="font-sans text-base font-semibold">We value your privacy</h2>
      <p className="mt-1.5 text-brown-700">
        TempleAddress uses Google Analytics cookies to count visits and understand which pages help devotees, so we can improve the site. We do not use advertising cookies.{' '}
        <Link href="/policies/cookie" className="underline hover:text-brown-900">Cookie policy</Link>
      </p>
      {choice !== 'unset' && <p className="mt-1.5 text-xs text-brown-600" role="status">Current choice: analytics {choice === 'granted' ? 'accepted' : 'declined'}.</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-p flex-1 cursor-pointer !py-2" onClick={() => selectChoice('granted')}>Accept</button>
        <button type="button" className="btn-g flex-1 cursor-pointer !py-2" onClick={() => selectChoice('denied')}>Decline</button>
      </div>
    </section>}
  </>
}
