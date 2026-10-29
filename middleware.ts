import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Refreshes the staff session cookie on /admin requests. It does NOT authorise anything:
 * every admin page and action checks the session itself, and the database enforces
 * roles again (RLS and function checks).
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const secure = process.env.APP_ENV === 'production';
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, { ...options, httpOnly: true, sameSite: 'lax', secure, path: '/' });
        }
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = { matcher: ['/admin/:path*'] };
