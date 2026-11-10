import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/env';
import { staffClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Landing point for password-reset email links (A-29). Supports both Supabase link styles:
 * `?code=` (PKCE, opened in the same browser that asked) and `?token_hash=&type=` (works on
 * any device; needs the recovery email template set as in docs/DEPLOYMENT.md).
 * Only redirects within /admin, so the link cannot be abused to send people elsewhere.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const next = url.searchParams.get('next') ?? '/admin/reset-password';
  const safeNext = /^\/admin(\/[\w\-/]*)?$/.test(next) ? next : '/admin/reset-password';
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const db = await staffClient();
  let ok = false;
  if (code) ok = !(await db.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type === 'recovery') ok = !(await db.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  return NextResponse.redirect(new URL(ok ? safeNext : '/admin/login?state=link-expired', serverEnv().SITE_URL));
}
