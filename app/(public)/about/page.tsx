import type { Metadata } from 'next';
import { site } from '@/content/site';

export const metadata: Metadata = { title: 'About us' };

// Colour tiles (feedback items 2 and 3); each pair meets WCAG AA contrast.
const TONES = [
  'bg-plum-700 text-white',
  'bg-sun-400 text-navy-900',
  'bg-navy-700 text-white',
  'bg-plum-100 text-plum-800',
];

export default function AboutPage() {
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">About {site.name}</h1>
      <p className="mt-2 text-xl font-semibold italic text-plum-800">{site.slogan}</p>
      <p className="mt-4 max-w-3xl text-lg">
        {site.name} is the main dining hall at {site.university}. This website is owned by {site.name}.
      </p>

      <section aria-labelledby="who" className="mt-8">
        <h2 id="who" className="text-xl font-bold">
          Who we serve
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {site.servesGroups.map((g, i) => (
            <li key={g} className={`rounded-2xl p-4 font-bold shadow-sm ${TONES[i % TONES.length]}`}>
              {g}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="commitment" className="mt-10 rounded-3xl bg-plum-50 p-6">
        <h2 id="commitment" className="text-xl font-bold">
          Our commitment
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {site.commitments.map((c) => (
            <li key={c} className="flex gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <span
                aria-hidden="true"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-plum-700 text-sm text-white"
              >
                ✓
              </span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
