import 'server-only';
import { serverEnv } from '@/lib/env';

export type TurnstileResult = { ok: true } | { ok: false; reason: 'missing' | 'rejected' | 'unavailable' };

/** Server-side Turnstile verification. Fails closed: any doubt means no submission. */
export async function verifyTurnstile(token: string | null, ip: string): Promise<TurnstileResult> {
  if (!token || token.length > 2048) return { ok: false, reason: 'missing' };
  const env = serverEnv();
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip !== 'unknown') body.set('remoteip', ip);
  try {
    const res = await fetch(env.TURNSTILE_VERIFY_URL, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    const out = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
    if (out.success !== true) return { ok: false, reason: 'rejected' };
    const expectedHost = new URL(env.SITE_URL).hostname;
    if (env.APP_ENV === 'production' && out.hostname !== expectedHost) return { ok: false, reason: 'rejected' };
    if (out.action && out.action !== 'feedback') return { ok: false, reason: 'rejected' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
