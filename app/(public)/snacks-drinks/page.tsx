import type { Metadata } from 'next';
import { Photo } from '@/components/photo';
import { getPublishedProducts } from '@/lib/data/public';
import { formatDateTime, formatUgx } from '@/lib/format';
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABEL, type ProductCategory } from '@/lib/types';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Snacks & Drinks' };

/** Colour accent per subsection; each pairing keeps text at WCAG AA contrast. */
const ACCENT: Record<ProductCategory, { band: string; chip: string }> = {
  snacks: { band: 'border-sun-400', chip: 'bg-sun-400 text-navy-900' },
  drinks: { band: 'border-navy-700', chip: 'bg-navy-700 text-white' },
  ice_cream: { band: 'border-plum-700', chip: 'bg-plum-700 text-white' },
};

export default async function SnacksDrinksPage() {
  const { entries, publishedAt } = await getPublishedProducts();
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Snacks &amp; Drinks</h1>
      <p className="mt-2 text-navy-700">From the Snack Center and the Ice Cream Center at the dining hall.</p>
      {publishedAt && <p className="mt-1 text-sm text-navy-500">Prices updated {formatDateTime(publishedAt)}</p>}

      {entries.length === 0 ? (
        <p className="card mt-6 text-navy-700">
          Products and prices will appear here once the dining hall publishes them.
        </p>
      ) : (
        <>
          <nav aria-label="Sections" className="mt-6 flex flex-wrap gap-2">
            {PRODUCT_CATEGORIES.map((c) => (
              <a key={c} href={`#${c}`} className={`btn no-underline ${ACCENT[c].chip}`}>
                {PRODUCT_CATEGORY_LABEL[c]}
              </a>
            ))}
          </nav>
          {PRODUCT_CATEGORIES.map((c) => {
            const list = entries.filter((p) => p.category === c);
            return (
              <section key={c} id={c} aria-labelledby={`${c}-heading`} className="mt-10 scroll-mt-24">
                <h2 id={`${c}-heading`} className={`border-l-8 pl-3 text-2xl font-bold ${ACCENT[c].band}`}>
                  {PRODUCT_CATEGORY_LABEL[c]}
                </h2>
                {list.length ? (
                  <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                    {list.map((p) => (
                      <li key={p.id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
                        <Photo
                          {...p}
                          alt={p.name}
                          sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
                          className="aspect-[4/3] rounded-none"
                        />
                        <div className="p-3">
                          <h3 className="leading-snug font-semibold">{p.name}</h3>
                          <p className="mt-1 text-lg font-extrabold text-plum-800">{formatUgx(p.price_ugx)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-navy-500">No {PRODUCT_CATEGORY_LABEL[c].toLowerCase()} listed yet.</p>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
