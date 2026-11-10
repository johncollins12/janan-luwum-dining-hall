import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/content/site';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = { title: 'Forgot password', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function ForgotPage() {
  return (
    <main id="main" className="container-page grid min-h-screen place-items-center py-10">
      <div className="card w-full max-w-md">
        <p className="eyebrow">{site.name}</p>
        <h1 className="mt-1 text-2xl font-extrabold">Forgot your password?</h1>
        <p className="mt-2 text-sm text-navy-700">
          Enter your staff email and we will send you a link to set a new password.
        </p>
        <div className="mt-4">
          <ForgotForm />
        </div>
        <p className="mt-4 text-sm">
          <Link href="/admin/login" className="font-semibold text-plum-700">
            Back to sign-in
          </Link>
        </p>
      </div>
    </main>
  );
}
