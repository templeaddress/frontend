import { apiRoot } from './lib/api-url.js'

const isDev = process.env.NODE_ENV !== 'production'
const analyticsEnabled = !isDev && process.env.NEXT_PUBLIC_APP_ENV === 'production'
  && /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? '')
const analyticsScript = analyticsEnabled ? ' https://www.googletagmanager.com/gtag/' : ''
const analyticsConnect = analyticsEnabled ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com' : ''

function origin(value) {
  try { return new URL(value || '').origin } catch { return '' }
}
const apiOrigin = () => origin(process.env.NEXT_PUBLIC_API_URL)
// Listing and event images may be served by the Django host itself.
const mediaOrigins = () => [...new Set([apiOrigin(), origin(process.env.TEMPLEADDRESS_API_URL)].filter(Boolean))].join(' ')

// Next.js needs inline scripts for hydration; everything else that may run or frame here is listed by name.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ''}https://checkout.razorpay.com https://*.razorpay.com https://accounts.google.com/gsi/ https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com/_/translate_http/${analyticsScript}`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://translate.googleapis.com https://www.gstatic.com/_/translate_http/ https://fonts.googleapis.com",
  `img-src 'self' data: blob: https: ${mediaOrigins()}`.trim(),
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self' https:",
  `connect-src 'self' ${apiOrigin()} https://*.razorpay.com https://accounts.google.com/gsi/ https://www.google.com/recaptcha/ https://translate.googleapis.com https://translate-pa.googleapis.com${analyticsConnect} ${isDev ? 'ws: http://localhost:* http://127.0.0.1:*' : ''}`.trim(),
  "frame-src https://*.razorpay.com https://accounts.google.com/gsi/ https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://translate.googleapis.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.razorpay.com https://pay.easebuzz.in https://testpay.easebuzz.in https://pgbiz.omniware.in",
  "frame-ancestors 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")' },
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }]),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'templeaddress-cloud.s3.amazonaws.com' },
      // Listing photos are also served from the bucket's regional endpoint.
      { protocol: 'https', hostname: 'templeaddress-cloud.s3.ap-south-1.amazonaws.com' },
      // Approved mobile uploads are streamed from the API's private storage.
      { protocol: 'https', hostname: 'api.templeaddress.com', pathname: '/api/v1/listings/media/**' },
      ...[...new Set([process.env.NEXT_PUBLIC_API_URL, process.env.TEMPLEADDRESS_API_URL]
        .map(origin).filter(Boolean))].map(value => {
        const url = new URL(value)
        return { protocol: url.protocol.slice(0, -1), hostname: url.hostname, port: url.port, pathname: '/api/v1/listings/media/**' }
      }),
      // Seed/demo records may still carry these placeholders until approved media is uploaded.
      { protocol: 'https', hostname: 'placehold.co' },
      { protocol: 'https', hostname: 'fonts.googleapis.com' },
    ],
  },
  // Allow CSS imports from node_modules (recharts uses them)
  transpilePackages: ['recharts'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  // Older links, including the mobile app's profile menu, use these short paths.
  async redirects() {
    return [
      ...['terms', 'privacy', 'refund'].map(kind => ({ source: `/${kind}`, destination: `/policies/${kind}`, permanent: true })),
      { source: '/cancellation-policy', destination: '/policies/cancellation', permanent: true },
      { source: '/refund-policy', destination: '/policies/refund', permanent: true },
      { source: '/privacy-policy', destination: '/policies/privacy', permanent: true },
      { source: '/contact', destination: '/support', permanent: false },
    ]
  },
  async rewrites() {
    const backend = process.env.TEMPLEADDRESS_API_URL || 'http://127.0.0.1:8000'
    return [{ source: '/api/backend/:path*', destination: `${apiRoot(backend)}/:path*` }]
  },
}

export default nextConfig
