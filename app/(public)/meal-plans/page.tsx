import type { Metadata } from 'next';
import { OfferingCards } from '@/components/offering-cards';
import { PaymentDetails } from '@/components/payment-details';
import { getPublishedContacts, getPublishedOfferings } from '@/lib/data/public';
import { formatDateTime } from '@/lib/format';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Meal plans' };

export default async function MealPlansPage() {
  const [offerings, contacts] = await Promise.all([getPublishedOfferings(), getPublishedContacts()]);
  const phone = contacts.entries.find((c) => c.kind === 'phone')?.value ?? null;
  // Shown only when an Administrator has verified and published them (C-05, O-4).
  const whatsapp = contacts.entries.find((c) => c.kind === 'whatsapp')?.value ?? null;
  const banks = contacts.entries.filter((c) => c.kind === 'bank_account');
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Meal plans</h1>
      {offerings.publishedAt && (
        <p className="mt-1 text-sm text-navy-500">Prices confirmed {formatDateTime(offerings.publishedAt)}</p>
      )}
      <div className="mt-6">
        <OfferingCards entries={offerings.entries} phone={phone} whatsapp={whatsapp} />
      </div>
      <PaymentDetails banks={banks} className="mt-8" />
      <p className="mt-8 text-navy-700">For enrolment details, contact the dining hall.</p>
    </div>
  );
}
