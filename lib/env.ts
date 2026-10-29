import 'server-only';
import { z } from 'zod';

export const CLOUDFLARE_SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
// Cloudflare's documented Turnstile test keys start with these prefixes.
const TURNSTILE_TEST_KEY = /^[123]x0{10,}/;

const schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']),
  SITE_URL: z.url(),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  FEEDBACK_DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
  TURNSTILE_SECRET_KEY: z.string().min(10),
  TURNSTILE_VERIFY_URL: z.url().default(CLOUDFLARE_SITEVERIFY),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(10),
  NEXT_PUBLIC_TURNSTILE_MODE: z.enum(['widget', 'offline-test']).default('widget'),
  RATE_LIMIT_SECRET: z.string().min(32),
  CLIENT_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .default('x-forwarded-for'),
});

export type ServerEnv = z.infer<typeof schema>;

/** True for Supabase secret keys: new-style sb_secret_*, or a legacy JWT with role service_role. */
export function isSecretSupabaseKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8')) as { role?: unknown };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

/** Validates raw environment values. Exported for unit tests. */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server configuration: ${fields}`);
  }
  const env = parsed.data;
  // The app must never hold a key that bypasses RLS (decision C-12), in any environment.
  if (isSecretSupabaseKey(env.SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error('Invalid server configuration: SUPABASE_PUBLISHABLE_KEY is a secret (service-role) key');
  }
  if (env.APP_ENV === 'production') {
    const problems: string[] = [];
    if (env.TURNSTILE_VERIFY_URL !== CLOUDFLARE_SITEVERIFY) problems.push('TURNSTILE_VERIFY_URL must be Cloudflare');
    if (env.NEXT_PUBLIC_TURNSTILE_MODE !== 'widget') problems.push('NEXT_PUBLIC_TURNSTILE_MODE must be widget');
    if (TURNSTILE_TEST_KEY.test(env.TURNSTILE_SECRET_KEY)) problems.push('TURNSTILE_SECRET_KEY is a test key');
    if (TURNSTILE_TEST_KEY.test(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)) problems.push('site key is a test key');
    if (!env.SUPABASE_URL.startsWith('https://')) problems.push('SUPABASE_URL must use https');
    if (!env.SITE_URL.startsWith('https://')) problems.push('SITE_URL must use https');
    if (!/sslmode=(require|verify-ca|verify-full)/.test(env.FEEDBACK_DATABASE_URL))
      problems.push('FEEDBACK_DATABASE_URL must set sslmode=require or stricter');
    if (problems.length) throw new Error(`Unsafe production configuration: ${problems.join('; ')}`);
  }
  return env;
}

let cached: ServerEnv | undefined;
export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
