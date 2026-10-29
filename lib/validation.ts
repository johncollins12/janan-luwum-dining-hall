import { z } from 'zod';

import { CUSTOMER_GROUPS, FEEDBACK_CATEGORIES } from './feedback-options';

export { CATEGORY_LABEL, CUSTOMER_GROUPS, FEEDBACK_CATEGORIES, GROUP_LABEL } from './feedback-options';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9 ]{8,16}$/;

/** Shared by the form and the server action; the database enforces the same limits. */
export const feedbackSchema = z
  .object({
    category: z.enum(FEEDBACK_CATEGORIES, { message: 'Choose what your feedback is about.' }),
    message: z
      .string()
      .trim()
      .min(10, 'Please write at least 10 characters.')
      .max(2000, 'Please keep it under 2,000 characters.'),
    rating: z.coerce.number().int().min(1).max(5).nullable().optional(),
    customer_group: z.enum(CUSTOMER_GROUPS).nullable().optional(),
    name: optionalText(100),
    contact: optionalText(120).refine((v) => v == null || EMAIL.test(v) || PHONE.test(v), {
      message: 'Enter an email address or a phone number.',
    }),
    consent_to_contact: z.boolean(),
  })
  .refine((v) => v.contact == null || v.consent_to_contact, {
    path: ['consent_to_contact'],
    message: 'Tick the box if you want us to contact you, or leave the contact field empty.',
  });

export type FeedbackInput = z.infer<typeof feedbackSchema>;

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    out[key] ??= issue.message;
  }
  return out;
}
