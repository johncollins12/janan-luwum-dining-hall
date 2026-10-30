import { describe, expect, it } from 'vitest';
import { friendlyDbError } from '@/lib/errors';
import { formatUgx, kampalaDayOfWeek } from '@/lib/format';

describe('formatting', () => {
  it('formats Uganda shillings without decimals', () => {
    expect(formatUgx(1300000)).toBe('UGX 1,300,000');
    expect(formatUgx(5000)).toBe('UGX 5,000');
  });
  it('computes "today" in Kampala (UTC+3), not the server zone', () => {
    // 22:30 UTC Saturday is already Sunday 01:30 in Kampala.
    expect(kampalaDayOfWeek(new Date('2026-10-31T22:30:00Z'))).toBe(0);
    expect(kampalaDayOfWeek(new Date('2026-10-31T20:59:00Z'))).toBe(6);
  });
});

describe('database error messages', () => {
  it('never echoes raw internals for unknown errors', () => {
    expect(friendlyDbError({ code: 'XX000', message: 'relation secret_table failed at ...' })).toBe(
      'Something went wrong. Please try again.',
    );
  });
  it('explains last-Administrator refusals and permissions', () => {
    expect(
      friendlyDbError({ code: '23514', message: 'violates check constraint "at_least_one_active_admin"' }),
    ).toMatch(/no active Administrator/);
    expect(friendlyDbError({ code: '42501' })).toBe('You do not have permission to do that.');
  });
  it('passes through messages our own functions raise', () => {
    expect(friendlyDbError({ code: 'P0001', message: 'menu version has no entries' })).toBe(
      'Menu version has no entries.',
    );
  });
});
