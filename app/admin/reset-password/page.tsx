import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { site } from '@/content/site';
import { currentStaff } from '@/lib/auth';
import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'Set a new password', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage() {
  const staff = await currentStaff();
  // Reached through a reset link, which signs the person in; without it the link expired.
  if (!staff) redirect('/admin/login?state=link-expired');
  return (
    <main id="main" className="container-page grid min-h-screen place-items-center py-10">
      <div className="card w-full max-w-md">
        <p className="eyebrow">{site.name}</p>
        <h1 className="mt-1 text-2xl font-extrabold">Set a new password</h1>
        <p className="mt-2 text-sm text-navy-700">For {staff.user.email}</p>
        <div className="mt-4">
          <ResetForm />
        </div>
      </div>
    </main>
  );
}
