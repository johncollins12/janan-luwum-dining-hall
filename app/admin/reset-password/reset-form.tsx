'use client';

import { useActionState } from 'react';
import { NewPasswordFields } from '@/components/new-password-fields';
import { Notice } from '@/components/notice';
import { setNewPassword, type NewPasswordState } from '../login/actions';

export function ResetForm() {
  const [state, action, pending] = useActionState<NewPasswordState, FormData>(setNewPassword, {});
  return (
    <form action={action} className="grid gap-4">
      {state.error && <Notice tone="error" title={state.error} />}
      <NewPasswordFields />
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? 'Saving…' : 'Set new password'}
      </button>
    </form>
  );
}
