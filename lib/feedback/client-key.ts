import { createHmac } from 'node:crypto';

/**
 * Daily-rotating, non-reversible visitor key for rate limiting (v3 §9.2). The raw IP
 * address is never stored or logged; only this HMAC reaches the database.
 */
export function clientKey(ip: string, secret: string, now: Date = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return createHmac('sha256', secret).update(`${ip.trim().toLowerCase()}|${day}`).digest('hex');
}

/** First address in the configured forwarding header, as set by the hosting platform. */
export function clientIpFrom(headerValue: string | null): string {
  const first = headerValue?.split(',')[0]?.trim();
  return first && first.length <= 64 ? first : 'unknown';
}
