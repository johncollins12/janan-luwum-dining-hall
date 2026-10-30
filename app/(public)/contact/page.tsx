import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/content/site';
import { getPublishedContacts } from '@/lib/data/public';
import { MEAL_LABEL, type ContactEntry } from '@/lib/types';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Contact us' };

function telHref(v: string) {
  return `tel:${v.replace(/[^\d+]/g, '')}`;
}

function ContactValue({ c }: { c: ContactEntry }) {
  if (c.kind === 'phone')
    return (
      <a className="font-semibold text-plum-700" href={telHref(c.value)}>
        {c.value}
      </a>
    );
  if (c.kind === 'whatsapp')
    return (
      <a className="font-semibold text-plum-700" href={`https://wa.me/${c.value.replace(/\D/g, '')}`}>
        {c.value}
      </a>
    );
  if (c.kind === 'email')
    return (
      <a className="font-semibold text-plum-700" href={`mailto:${c.value}`}>
        {c.value}
      </a>
    );
  return <span className="whitespace-pre-line">{c.value}</span>;
}

export default async function ContactPage() {
  const { entries } = await getPublishedContacts();
  const reach = entries.filter((c) => ['phone', 'whatsapp', 'email'].includes(c.kind));
  const hours = entries.filter((c) => c.kind === 'opening_hours' || c.kind === 'service_hours');
  const location = entries.filter((c) => c.kind === 'location');
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Contact us</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card" aria-labelledby="reach">
          <h2 id="reach" className="text-xl font-bold">
            Enquiries
          </h2>
          {reach.length ? (
            <ul className="mt-3 grid gap-3">
              {reach.map((c) => (
                <li key={c.id}>
                  <span className="block text-sm text-navy-500">{c.label}</span>
                  <ContactValue c={c} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-navy-700">
              Contact details are being confirmed. Please visit us at the dining hall.
            </p>
          )}
        </section>
        <section className="card" aria-labelledby="where">
          <h2 id="where" className="text-xl font-bold">
            Where to find us
          </h2>
          <p className="mt-2">{site.locationText}</p>
          {location.map((c) => (
            <p key={c.id} className="mt-2">
              <span className="block text-sm text-navy-500">{c.label}</span>
              <ContactValue c={c} />
            </p>
          ))}
          <h2 className="mt-6 text-xl font-bold">Opening hours</h2>
          {hours.length ? (
            <ul className="mt-2 grid gap-2">
              {hours.map((c) => (
                <li key={c.id}>
                  <span className="block text-sm text-navy-500">
                    {c.meal_period ? MEAL_LABEL[c.meal_period] : c.label}
                  </span>
                  <ContactValue c={c} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-navy-700">Opening hours are being confirmed.</p>
          )}
        </section>
      </div>
      <p className="mt-8">
        Have a comment or suggestion?{' '}
        <Link className="font-semibold text-plum-700" href="/feedback">
          Send us feedback
        </Link>
        .
      </p>
    </div>
  );
}
