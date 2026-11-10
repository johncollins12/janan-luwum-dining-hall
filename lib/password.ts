import { z } from 'zod';

/** Staff password rules (decision A-29). Supabase Auth enforces the same minimum. */
export const PASSWORD_MIN = 12;

export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
      .max(128, 'Use at most 128 characters.'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'The two passwords do not match.', path: ['confirm'] });

/** Friendly text for Supabase Auth password errors; never echoes internals. */
export function passwordErrorMessage(error: { code?: string; message?: string } | null): string {
  const code = error?.code ?? '';
  if (code === 'same_password') return 'Choose a password different from your current one.';
  if (code === 'weak_password') return `That password is too weak. Use at least ${PASSWORD_MIN} characters.`;
  if (code === 'reauthentication_needed') return 'Please sign in again, then change your password.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit')
    return 'Too many attempts. Please wait a few minutes and try again.';
  return 'Your password could not be changed. Please try again.';
}
