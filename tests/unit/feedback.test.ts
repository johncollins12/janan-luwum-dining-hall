import { describe, expect, it } from 'vitest';
import { clientIpFrom, clientKey } from '@/lib/feedback/client-key';
import { feedbackSchema, fieldErrors } from '@/lib/validation';

describe('visitor key', () => {
  const secret = 's'.repeat(32);
  const day = new Date('2026-10-29T10:00:00Z');
  it('is a 64-hex HMAC that never contains the address', () => {
    const k = clientKey('196.43.128.10', secret, day);
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('196');
  });
  it('is stable within a day and rotates daily', () => {
    expect(clientKey('1.2.3.4', secret, day)).toBe(clientKey('1.2.3.4', secret, new Date('2026-10-29T23:59:59Z')));
    expect(clientKey('1.2.3.4', secret, day)).not.toBe(clientKey('1.2.3.4', secret, new Date('2026-10-30T00:00:01Z')));
  });
  it('differs per visitor and per secret', () => {
    expect(clientKey('1.2.3.4', secret, day)).not.toBe(clientKey('1.2.3.5', secret, day));
    expect(clientKey('1.2.3.4', secret, day)).not.toBe(clientKey('1.2.3.4', 't'.repeat(32), day));
  });
  it('uses the first forwarded address and tolerates junk', () => {
    expect(clientIpFrom('203.0.113.7, 10.0.0.1')).toBe('203.0.113.7');
    expect(clientIpFrom(null)).toBe('unknown');
    expect(clientIpFrom('x'.repeat(100))).toBe('unknown');
  });
});

describe('feedback validation', () => {
  const ok = { category: 'food', message: 'Lunch was very good today.', consent_to_contact: false };
  it('accepts a minimal message and normalises empty optional fields', () => {
    const r = feedbackSchema.parse({ ...ok, name: '  ', contact: '' });
    expect(r.name).toBeNull();
    expect(r.contact).toBeNull();
  });
  it.each([
    [{ ...ok, message: 'short' }, 'message'],
    [{ ...ok, message: 'x'.repeat(2001) }, 'message'],
    [{ ...ok, category: 'gossip' }, 'category'],
    [{ ...ok, rating: 6 }, 'rating'],
    [{ ...ok, contact: 'not-contact-info' }, 'contact'],
    [{ ...ok, contact: 'me@example.com' }, 'consent_to_contact'],
    [{ ...ok, name: 'n'.repeat(101) }, 'name'],
  ])('rejects invalid input (%#)', (input, field) => {
    const r = feedbackSchema.safeParse(input);
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error))).toContain(field);
  });
  it('accepts email or Ugandan phone with consent', () => {
    expect(feedbackSchema.safeParse({ ...ok, contact: 'me@example.com', consent_to_contact: true }).success).toBe(true);
    expect(feedbackSchema.safeParse({ ...ok, contact: '0772 972 517', consent_to_contact: true }).success).toBe(true);
    expect(feedbackSchema.safeParse({ ...ok, contact: '+256 772 972517', consent_to_contact: true }).success).toBe(
      true,
    );
  });
});
