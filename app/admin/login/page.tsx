import Link from 'next/link';
import type { Metadata } from 'next';
import { Notice } from '@/components/notice';
import { site } from '@/content/site';
import { LoginForm } from './login-form';
import { signOut } from './actions';
import { currentStaff } from '@/lib/auth';

export const metadata: Metadata = { title: 'Staff sign-in', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state } = await searchParams;
  const staff = await currentStaff();
  const inactive = staff && (!staff.profile || staff.profile.status !== 'active');
  return (
    <main id="main" className="container-page grid min-h-screen place-items-center py-10">
      <div className="card w-full max-w-md">
        <p className="eyebrow">{site.name}</p>
        <h1 className="mt-1 text-2xl font-extrabold">Staff sign-in</h1>
        <div className="mt-4 grid gap-4">
          {state === 'signed-out' && <Notice tone="success" title="You have signed out." />}
          {state === 'link-expired' && (
            <Notice tone="error" title="That link has expired or was already used. Please request a new one." />
          )}
          {inactive ? (
            <>
              <Notice
                tone="warning"
                title={
                  staff.profile?.status === 'deactivated'
                    ? 'This account has been deactivated.'
                    : 'Your account is awaiting activation.'
                }
              >
                An Administrator must{' '}
                {staff.profile?.status === 'deactivated'
                  ? 'contact the system owner to restore it'
                  : 'activate it and assign your role'}{' '}
                before you can use the staff portal.
              </Notice>
              <form action={signOut}>
                <button className="btn-secondary" type="submit">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <LoginForm />
          )}
          <p className="text-sm">
            <Link href="/admin/forgot" className="font-semibold text-plum-700">
              Forgot your password?
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
