import { site } from '@/content/site';
import { bankStyle } from '@/lib/banks';
import type { ContactEntry } from '@/lib/types';

/**
 * "How to make payments" (A-23), shared by the Meal Plans and Home pages so they always
 * agree. Each bank has its own colour band and logo (A-26). Renders nothing unless
 * verified, published bank accounts exist.
 */
export function PaymentDetails({ banks, className = '' }: { banks: ContactEntry[]; className?: string }) {
  if (banks.length === 0) return null;
  const names = [...new Set(banks.map((b) => b.account_name).filter(Boolean))];
  return (
    <section aria-labelledby="pay-title" id="pay" className={`card scroll-mt-24 ${className}`}>
      <h2 className="text-xl font-bold" id="pay-title">
        How to make payments
      </h2>
      {names.length === 1 && (
        <p className="mt-2">
          Please make all meal payments in the name of <strong>{names[0]}</strong>.
        </p>
      )}
      <p className="mt-1 rounded-lg bg-sun-300/40 px-3 py-2 text-sm font-semibold">{site.paymentNote}</p>
      <h3 className="mt-5 font-bold">Bank account details</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {banks.map((b) => {
          const s = bankStyle(b.bank_name);
          return (
            <li key={b.id} className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
              <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: s.color }}>
                <span className="grid h-10 min-w-10 place-items-center rounded-lg bg-white px-1.5">
                  {s.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.logo.src} alt="" width={s.logo.width} height={s.logo.height} className="h-7 w-auto" />
                  ) : (
                    <span className="text-xs font-extrabold" style={{ color: s.color }} aria-hidden="true">
                      {s.initials}
                    </span>
                  )}
                </span>
                <span className="font-bold">{b.bank_name}</span>
              </div>
              <div className="px-4 py-3">
                <span className="block font-mono text-lg tracking-wide">{b.value}</span>
                <span className="block text-sm text-navy-700">Account name: {b.account_name}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
