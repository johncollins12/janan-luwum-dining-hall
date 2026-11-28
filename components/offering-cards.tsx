import Link from 'next/link';
import { formatUgx, whatsappHref } from '@/lib/format';
import type { OfferingEntry } from '@/lib/types';

function Price({ o }: { o: OfferingEntry }) {
  if (o.price_ugx == null) return null;
  return (
    <p className="mt-3">
      <span className="text-xl font-extrabold whitespace-nowrap text-plum-800">{formatUgx(o.price_ugx)}</span>
      <span className="block text-sm text-navy-700">{o.price_basis === 'per_meal' ? 'per meal' : 'per semester'}</span>
    </p>
  );
}

function Enquire({ phone, name }: { phone: string | null; name: string }) {
  return phone ? (
    <a
      className="btn-secondary mt-4 no-underline"
      href={`tel:${phone.replace(/[^\d+]/g, '')}`}
      aria-label={`Enquire about ${name} by phone`}
    >
      Enquire
    </a>
  ) : (
    <Link className="btn-secondary mt-4 no-underline" href="/contact" aria-label={`Enquire about ${name}`}>
      Enquire
    </Link>
  );
}

// Distinct colour band per plan (feedback item 3).
const PLAN_EDGES = ['border-t-plum-700', 'border-t-sun-400', 'border-t-navy-700', 'border-t-plum-600'];

/** Semester plans and other offerings, shown only after an Administrator verified and published them. */
export function OfferingCards({
  entries,
  phone,
  whatsapp,
  compact = false,
}: {
  entries: OfferingEntry[];
  phone: string | null;
  whatsapp?: string | null;
  compact?: boolean;
}) {
  const chat = whatsappHref(whatsapp);
  const plans = entries.filter((o) => o.kind === 'semester_plan');
  const others = entries.filter((o) => o.kind !== 'semester_plan');
  if (entries.length === 0) {
    return (
      <p className="card text-navy-700">Meal plans and prices will appear here once the dining hall confirms them.</p>
    );
  }
  return (
    <div className="grid gap-6">
      {plans.length > 0 && (
        <div>
          {!compact && <h2 className="mb-3 text-xl font-bold">Semester meal plans</h2>}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((o, i) => (
              <li key={o.id} className={`card flex flex-col border-t-8 ${PLAN_EDGES[i % PLAN_EDGES.length]}`}>
                <h3 className="text-lg font-bold">{o.public_name}</h3>
                <p className="mt-1 text-navy-700">{o.inclusions_text}</p>
                <Price o={o} />
                <div className="mt-auto flex flex-wrap items-center gap-x-2">
                  <Enquire phone={phone} name={o.public_name ?? 'this plan'} />
                  {chat && (
                    <a
                      className="btn-secondary mt-4 border-green-700 bg-green-700 text-white hover:bg-green-800 hover:text-white no-underline"
                      href={chat}
                      aria-label={`Enquire about ${o.public_name ?? 'this plan'} on WhatsApp`}
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {others.length > 0 && (
        <div>
          <h2 className={compact ? 'mb-3 text-lg font-bold' : 'mb-3 text-xl font-bold'}>Also available</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <li
                key={o.id}
                className="rounded-2xl border border-line border-l-8 border-l-sun-400 bg-white p-5 shadow-sm"
              >
                <h3 className="font-bold">{o.public_name}</h3>
                <p className="mt-1 text-navy-700">{o.inclusions_text}</p>
                <Price o={o} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
