'use client';

import { useActionState } from 'react';
import { Notice } from '@/components/notice';
import { requestPasswordReset, type ResetRequestState } from '../login/actions';

export function ForgotForm() {
  const [state, action, pending] = useActionState<ResetRequestState, FormData>(requestPasswordReset, {});
  if (state.sent)
    return (
      <Notice tone="success" title="Check your email">
        If that address belongs to a staff account, a link to set a new password is on its way. The link works once and
        expires after an hour.
      </Notice>
    );
  return (
    <form action={action} className="grid gap-4">
      {state.error && <Notice tone="error" title={state.error} />}
      <div>
        <label htmlFor="email" className="field-label">
          Staff email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field-input" />
      </div>
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? 'Sending…' : 'Send reset link'}
      </button>
    </form>
  );
}
