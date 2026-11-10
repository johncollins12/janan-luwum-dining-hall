'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { serverEnv } from '@/lib/env';
import { newPasswordSchema, passwordErrorMessage } from '@/lib/password';
import { staffClient } from '@/lib/supabase/server';

const schema = z.object({
  email: z.email('Enter your staff email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

export interface LoginState {
  error?: string;
  email?: string;
}

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: String(form.get('email') ?? '').trim(),
    password: String(form.get('password') ?? ''),
  });
  const email = String(form.get('email') ?? '');
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, email };
  const db = await staffClient();
  const { error } = await db.auth.signInWithPassword(parsed.data);
  // One message for every failure, so the form does not reveal which emails exist.
  if (error) return { error: 'That email and password combination was not recognised.', email };
  redirect('/admin');
}

export async function signOut() {
  const db = await staffClient();
  await db.auth.signOut();
  redirect('/admin/login?state=signed-out');
}

export interface ResetRequestState {
  sent?: boolean;
  error?: string;
}

/**
 * Sends a password-reset email (A-29). Always answers the same way, whether or not the
 * email belongs to a staff account, so the form cannot be used to discover accounts.
 */
export async function requestPasswordReset(_prev: ResetRequestState, form: FormData): Promise<ResetRequestState> {
  const parsed = z.email().safeParse(String(form.get('email') ?? '').trim());
  if (!parsed.success) return { error: 'Enter your staff email address.' };
  const db = await staffClient();
  await db.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${serverEnv().SITE_URL}/admin/auth/confirm?next=/admin/reset-password`,
  });
  return { sent: true };
}

export interface NewPasswordState {
  error?: string;
}

/** Sets a new password for the person signed in through a reset link. */
export async function setNewPassword(_prev: NewPasswordState, form: FormData): Promise<NewPasswordState> {
  const parsed = newPasswordSchema.safeParse({
    password: String(form.get('password') ?? ''),
    confirm: String(form.get('confirm') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const db = await staffClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return { error: 'This reset link has expired. Please request a new one.' };
  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: passwordErrorMessage(error) };
  redirect('/admin?notice=' + encodeURIComponent('Your new password is set.'));
}
