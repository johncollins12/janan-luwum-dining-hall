import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/env';

/**
 * Staff client: runs as the signed-in person (Postgres role `authenticated` with their
 * own JWT), so RLS and the database functions enforce their real role.
 * Session cookies are httpOnly and set only by server code.
 */
export async function staffClient(): Promise<SupabaseClient> {
  const env = serverEnv();
  const store = await cookies();
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) {
            store.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: 'lax',
              secure: env.APP_ENV === 'production',
              path: '/',
            });
          }
        } catch {
          // Called from a Server Component: cookies are read-only there; middleware refreshes them.
        }
      },
    },
  });
}

/** Public client: no session, runs as Postgres role `anon` (published content only). */
export function publicClient(): SupabaseClient {
  const env = serverEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
