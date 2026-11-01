import { site } from '@/content/site';
import type { ContactEntry } from '@/lib/types';

/**
 * "How to make payments" (decision A-23), shared by the Meal Plans and Home pages so they
 * always agree. Renders nothing unless verified, published bank accounts exist.
 */
export function PaymentDetails({ banks, className = '' }: { banks: ContactEntry[]; className?: string }) {
  if (banks.length === 0) return null;
  // The account name comes from the verified entries themselves.
  const names = [...new Set(banks.map((b) => b.account_name).filter(Boolean))];
  return (
    <section aria-labelledby="pay" className={`card ${className}`}>
      <h2 id="pay" className="text-xl font-bold">
        How to make payments
      </h2>
      {names.length === 1 && (
        <p className="mt-2">
          Please make all meal payments in the name of <strong>{names[0]}</strong>.
        </p>
      )}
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
  );
}
