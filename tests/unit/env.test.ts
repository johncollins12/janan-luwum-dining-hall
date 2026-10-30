import { describe, expect, it } from 'vitest';
import { CLOUDFLARE_SITEVERIFY, isSecretSupabaseKey, parseServerEnv } from '@/lib/env';

const jwt = (role: string) =>
  ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'sig'].join('.');

const prod = {
  APP_ENV: 'production',
  SITE_URL: 'https://dining.example.ug',
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz',
  FEEDBACK_DATABASE_URL: 'postgres://feedback_writer:x@db.example:6543/postgres?sslmode=require',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAArealsecretvalue',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAAArealsitekey',
  RATE_LIMIT_SECRET: 'r'.repeat(40),
};

describe('server environment validation', () => {
  it('accepts a correct production configuration and defaults to Cloudflare', () => {
    const env = parseServerEnv(prod);
    expect(env.TURNSTILE_VERIFY_URL).toBe(CLOUDFLARE_SITEVERIFY);
    expect(env.NEXT_PUBLIC_TURNSTILE_MODE).toBe('widget');
    expect(env.CLIENT_IP_HEADER).toBe('x-forwarded-for');
  });

  it.each([
    ['a non-Cloudflare verify URL', { TURNSTILE_VERIFY_URL: 'http://127.0.0.1:1/verify' }, /must be Cloudflare/],
    ['offline test widget', { NEXT_PUBLIC_TURNSTILE_MODE: 'offline-test' }, /must be widget/],
    ['Turnstile test secret', { TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' }, /test key/],
    [
      'Turnstile test site key',
      { NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA' },
      /site key is a test key/,
    ],
    ['http Supabase URL', { SUPABASE_URL: 'http://abc.supabase.co' }, /SUPABASE_URL must use https/],
    ['http site URL', { SITE_URL: 'http://dining.example.ug' }, /SITE_URL must use https/],
    ['unencrypted database URL', { FEEDBACK_DATABASE_URL: 'postgres://u:p@h:5432/db' }, /sslmode/],
  ])('refuses production with %s', (_name, override, msg) => {
    expect(() => parseServerEnv({ ...prod, ...override })).toThrow(msg);
  });

  it('refuses a service-role key in every environment', () => {
    for (const APP_ENV of ['development', 'test', 'production']) {
      expect(() => parseServerEnv({ ...prod, APP_ENV, SUPABASE_PUBLISHABLE_KEY: jwt('service_role') })).toThrow(
        /secret/,
      );
      expect(() =>
        parseServerEnv({ ...prod, APP_ENV, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abcdefghijklmnopqrst' }),
      ).toThrow(/secret/);
    }
  });

  it('allows local test services outside production only', () => {
    const local = {
      ...prod,
      APP_ENV: 'test',
      SITE_URL: 'http://localhost:3000',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      FEEDBACK_DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db',
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      NEXT_PUBLIC_TURNSTILE_MODE: 'offline-test',
      TURNSTILE_VERIFY_URL: 'http://127.0.0.1:54324/turnstile/v0/siteverify',
    };
    expect(parseServerEnv(local).APP_ENV).toBe('test');
  });

  it('reports missing values by name', () => {
    expect(() => parseServerEnv({ APP_ENV: 'production' })).toThrow(/SUPABASE_URL/);
  });

  it('detects secret keys', () => {
    expect(isSecretSupabaseKey(jwt('service_role'))).toBe(true);
    expect(isSecretSupabaseKey(jwt('anon'))).toBe(false);
    expect(isSecretSupabaseKey('sb_publishable_x')).toBe(false);
    expect(isSecretSupabaseKey('not.a.jwt!')).toBe(false);
  });
});
