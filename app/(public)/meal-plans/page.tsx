import type { Metadata } from 'next';
import { OfferingCards } from '@/components/offering-cards';
import { site } from '@/content/site';
import { getPublishedContacts, getPublishedOfferings } from '@/lib/data/public';
import { formatDateTime } from '@/lib/format';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Meal plans' };

export default async function MealPlansPage() {
  const [offerings, contacts] = await Promise.all([getPublishedOfferings(), getPublishedContacts()]);
  const phone = contacts.entries.find((c) => c.kind === 'phone')?.value ?? null;
  // Shown only when an Administrator has verified and published them (C-05, O-4).
  const banks = contacts.entries.filter((c) => c.kind === 'bank_account');
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Meal plans</h1>
      {offerings.publishedAt && (
        <p className="mt-1 text-sm text-navy-500">Prices confirmed {formatDateTime(offerings.publishedAt)}</p>
      )}
      <div className="mt-6">
        <OfferingCards entries={offerings.entries} phone={phone} />
      </div>
      {banks.length > 0 && (
        <section aria-labelledby="pay" className="card mt-8">
          <h2 id="pay" className="text-xl font-bold">
            How to make payments
          </h2>
          {(() => {
            // The account name comes from the verified entries themselves (A-23).
            const names = [...new Set(banks.map((b) => b.account_name).filter(Boolean))];
            return names.length === 1 ? (
              <p className="mt-2">
                Please make all meal payments in the name of <strong>{names[0]}</strong>.
              </p>
            ) : null;
          })()}
          <p className="mt-1">{site.paymentNote}</p>
          <h3 className="mt-5 font-bold">Bank account details</h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {banks.map((b) => (
              <li key={b.id} className="rounded-lg bg-plum-50 p-3">
                <span className="block font-semibold">{b.bank_name}</span>
                <span className="block font-mono text-lg tracking-wide">{b.value}</span>
                <span className="block text-sm text-navy-700">Account name: {b.account_name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-8 text-navy-700">For enrolment details, contact the dining hall.</p>
    </div>
  );
}
