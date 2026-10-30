'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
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
