import type { Metadata } from 'next';
import { site } from '@/content/site';

export const metadata: Metadata = { title: 'About us' };

export default function AboutPage() {
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">About {site.name}</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card" aria-labelledby="who">
          <h2 id="who" className="text-xl font-bold">
            Who we are
          </h2>
          <p className="mt-2">
            {site.name} is the main dining hall at {site.university}. Catering is provided by {site.provider}, the
            official catering service provider for the university’s main campus.
          </p>
          <h3 className="mt-5 font-bold">Who we serve</h3>
          <ul className="mt-2 grid gap-1">
            {site.servesGroups.map((g) => (
              <li key={g} className="flex gap-2">
                <span aria-hidden="true" className="text-plum-700">
                  •
                </span>
                {g}
              </li>
            ))}
          </ul>
        </section>
        <section className="card" aria-labelledby="commitment">
          <h2 id="commitment" className="text-xl font-bold">
            Our commitment
          </h2>
          <ul className="mt-3 grid gap-2">
            {site.commitments.map((c) => (
              <li key={c} className="flex gap-2">
                <span aria-hidden="true" className="text-plum-700">
                  ✓
                </span>
                {c}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
