'use server';

import { headers } from 'next/headers';
import { serverEnv } from '@/lib/env';
import { clientIpFrom, clientKey } from '@/lib/feedback/client-key';
import { verifyTurnstile } from '@/lib/feedback/turnstile';
import { writeFeedback } from '@/lib/feedback/writer';
import { feedbackSchema, fieldErrors } from '@/lib/validation';

export interface FeedbackState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

export async function submitFeedback(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  const raw = {
    category: String(form.get('category') ?? ''),
    message: String(form.get('message') ?? ''),
    rating: form.get('rating') ? String(form.get('rating')) : null,
    customer_group: form.get('customer_group') ? String(form.get('customer_group')) : null,
    name: String(form.get('name') ?? ''),
    contact: String(form.get('contact') ?? ''),
    consent_to_contact: form.get('consent_to_contact') === 'on',
  };
  const values = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? '' : String(v)]));

  // Honeypot: real visitors never see or fill this field.
  if (String(form.get('website') ?? '') !== '') return { status: 'success' };

  const parsed = feedbackSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: 'error',
      message: 'Please check the highlighted fields.',
      errors: fieldErrors(parsed.error),
      values,
    };
  }

  const env = serverEnv();
  const ip = clientIpFrom((await headers()).get(env.CLIENT_IP_HEADER));
  const bot = await verifyTurnstile(String(form.get('cf-turnstile-response') ?? '') || null, ip);
  if (!bot.ok) {
    return {
      status: 'error',
      message:
        bot.reason === 'unavailable'
          ? 'We could not check the form right now. Please try again in a moment.'
          : 'Please complete the “I am human” check and try again.',
      values,
    };
  }

  const result = await writeFeedback(clientKey(ip, env.RATE_LIMIT_SECRET), parsed.data);
  if (!result.ok) {
    return {
      status: 'error',
      message:
        result.reason === 'rate_limited'
          ? 'Thank you — we have received several messages from you recently. Please try again a little later.'
          : 'Sorry, your feedback could not be sent right now. Please try again later.',
      values,
    };
  }
  return { status: 'success' };
}
