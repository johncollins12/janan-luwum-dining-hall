import type { Metadata } from 'next';
import Link from 'next/link';
import { FeedbackForm } from '@/components/feedback-form';

export const metadata: Metadata = { title: 'Feedback' };

export default function FeedbackPage() {
  return (
    <div className="container-page max-w-2xl py-10">
      <h1 className="text-3xl font-extrabold">Tell us what you think</h1>
      <p className="mt-2 text-navy-700">
        Your comments help us improve our meals and service. Feedback goes only to dining hall staff; read our{' '}
        <Link className="font-semibold text-plum-700" href="/privacy">
          privacy notice
        </Link>
        .
      </p>
      <div className="card mt-6">
        <FeedbackForm />
      </div>
    </div>
  );
}
