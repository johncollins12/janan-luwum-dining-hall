import type { NextConfig } from 'next';

// Security headers (v3 NFR-04). CSP note: a nonce-based policy would force every public
// page to render dynamically, defeating the static cache that keeps the menu online
// during a database outage (v3 section 5.4). Inline scripts are therefore allowed, but
// script sources are limited to this site and Cloudflare Turnstile, and framing,
// plugins and foreign form targets are blocked.
// Photos are served from the project's public Storage bucket (decision A-19).
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.SUPABASE_URL ?? '').origin;
  } catch {
    return '';
  }
})();

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${supabaseOrigin}`.trim(),
  "font-src 'self'",
  "connect-src 'self' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Photo uploads go through server actions: 4 MB photo plus form fields.
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
  reactStrictMode: true,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/admin/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
