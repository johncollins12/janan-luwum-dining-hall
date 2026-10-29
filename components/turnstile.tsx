'use client';

import Script from 'next/script';

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const MODE = process.env.NEXT_PUBLIC_TURNSTILE_MODE ?? 'widget';
// Cloudflare's documented dummy token for its test keys. Production configuration
// validation refuses offline-test mode (lib/env.ts).
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

export function Turnstile() {
  if (MODE === 'offline-test') {
    return (
      <div className="rounded-lg border border-dashed border-navy-500/40 p-3 text-sm text-navy-700">
        <input type="hidden" name="cf-turnstile-response" value={DUMMY_TOKEN} />
        Bot check simulated (local test environment).
      </div>
    );
  }
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      <div className="cf-turnstile" data-sitekey={SITE_KEY} data-action="feedback" data-theme="light" />
    </>
  );
}
