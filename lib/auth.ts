import 'server-only';
import { redirect } from 'next/navigation';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { staffClient } from '@/lib/supabase/server';
import type { StaffRole, StaffStatus } from '@/lib/types';

export interface StaffProfile {
  id: string;
  full_name: string;
  role: StaffRole;
  status: StaffStatus;
}
export interface StaffSession {
  db: SupabaseClient;
  user: User;
  profile: StaffProfile;
}

/** Verifies the session with Supabase Auth (getUser, not getSession) and loads the profile. */
export async function currentStaff(): Promise<{ db: SupabaseClient; user: User; profile: StaffProfile | null } | null> {
  const db = await staffClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile } = await db
    .from('staff_profiles')
    .select('id, full_name, role, status')
    .eq('id', data.user.id)
    .maybeSingle();
  return { db, user: data.user, profile: (profile as StaffProfile | null) ?? null };
}

/**
 * Page/action guard. The database enforces the same rules again (RLS and function
 * checks), so this is for correct UX, not the security boundary.
 */
export async function requireStaff(roles?: StaffRole[]): Promise<StaffSession> {
  const s = await currentStaff();
  if (!s) redirect('/admin/login');
  if (!s.profile || s.profile.status !== 'active') redirect('/admin/login?state=inactive');
  if (roles && !roles.includes(s.profile.role)) redirect('/admin?notice=denied');
  return { db: s.db, user: s.user, profile: s.profile };
}

export const can = {
  editMenu: (r: StaffRole) => r === 'administrator' || r === 'content_editor',
  manageSensitive: (r: StaffRole) => r === 'administrator',
  announcements: (r: StaffRole) => r === 'administrator' || r === 'content_editor',
  feedback: (r: StaffRole) => r === 'administrator' || r === 'feedback_reviewer',
  staff: (r: StaffRole) => r === 'administrator',
  audit: (r: StaffRole) => r === 'administrator',
};
