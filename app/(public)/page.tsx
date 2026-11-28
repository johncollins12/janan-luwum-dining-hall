import Link from 'next/link';
import { AnnouncementList } from '@/components/announcement-list';
import { GallerySlideshow } from '@/components/gallery-slideshow';
import { TodayMenu } from '@/components/menu-browser';
import { OfferingCards } from '@/components/offering-cards';
import { PaymentDetails } from '@/components/payment-details';
import { Photo } from '@/components/photo';
import { QuickLinks, type QuickLink } from '@/components/quick-links';
import { site } from '@/content/site';
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABEL } from '@/lib/types';
import {
  getPublishedAnnouncements,
  getPublishedContacts,
  getPublishedGallery,
  getPublishedMenu,
  getPublishedOfferings,
} from '@/lib/data/public';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export default async function HomePage() {
  const [menu, offerings, contacts, announcements, gallery] = await Promise.all([
    getPublishedMenu(),
    getPublishedOfferings(),
    getPublishedContacts(),
    getPublishedAnnouncements(),
    getPublishedGallery(),
  ]);
  const phone = contacts.entries.find((c) => c.kind === 'phone');
  const whatsapp = contacts.entries.find((c) => c.kind === 'whatsapp')?.value ?? null;
  const banks = contacts.entries.filter((c) => c.kind === 'bank_account');
  const heroPhoto = gallery[0];

  const links: QuickLink[] = [
    { href: '/menu', label: 'Today’s menu', icon: 'menu', tone: 'bg-sun-400 text-navy-900' },
    { href: '/meal-plans', label: 'Meal plans', icon: 'plans', tone: 'bg-plum-700 text-white' },
    ...(banks.length
      ? [{ href: '/meal-plans#pay', label: 'How to pay', icon: 'pay', tone: 'bg-navy-900 text-white' } as QuickLink]
      : []),
    { href: '/gallery', label: 'Gallery', icon: 'gallery', tone: 'bg-plum-100 text-plum-800' },
    { href: '/feedback', label: 'Feedback', icon: 'feedback', tone: 'bg-white text-navy-900' },
    { href: '/contact', label: 'Contact', icon: 'contact', tone: 'bg-navy-700 text-white' },
  ];

  return (
    <>
      <section className="bg-gradient-to-br from-plum-800 via-plum-700 to-plum-600 text-white">
        <div className="container-page grid items-center gap-8 pt-12 pb-16 sm:pt-16 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold tracking-wide text-sun-300 uppercase">{site.university}</p>
            <h1 className="mt-2 text-4xl leading-tight font-extrabold sm:text-5xl">{site.name}</h1>
            <p className="mt-3 text-2xl font-semibold italic text-sun-300">{site.slogan}</p>
            <p className="mt-4 max-w-xl text-lg text-white/90">
              Breakfast, lunch and dinner for {site.servesSentence}.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/menu" className="btn bg-sun-400 text-navy-900 no-underline hover:bg-sun-300">
                See today’s menu
              </Link>
              <Link href="/meal-plans" className="btn border border-white text-white no-underline hover:bg-white/10">
                Compare meal plans
              </Link>
              <Link href="/snacks-drinks#fast_foods" className="btn border border-white text-white no-underline hover:bg-white/10">
                FAST FOODS (ON ORDER)
              </Link>
            </div>
          </div>
          {heroPhoto ? (
            <div className="hidden rotate-1 rounded-3xl bg-white/10 p-2 shadow-2xl ring-1 ring-white/30 lg:block">
              <Photo
                {...heroPhoto}
                alt={heroPhoto.alt_text}
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="aspect-[4/3]"
              />
            </div>
          ) : (
            <div aria-hidden="true" className="hidden grid-cols-3 gap-3 lg:grid">
              <div className="h-40 rounded-3xl bg-sun-400" />
              <div className="mt-8 h-40 rounded-3xl bg-white/20" />
              <div className="h-40 rounded-3xl bg-navy-900/60" />
            </div>
          )}
        </div>
      </section>

      <QuickLinks links={links} />

      <AnnouncementList items={announcements} />

      <section aria-labelledby="snacks-heading" className="container-page mt-10">
        <h2 id="snacks-heading" className="text-2xl font-bold">Snacks Centre</h2>
        <nav aria-label="Snacks Centre categories" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT_CATEGORIES.map((category) => (
            <Link key={category} href={`/snacks-drinks#${category}`} className="btn-secondary no-underline">
              {PRODUCT_CATEGORY_LABEL[category]} <span aria-hidden="true">→</span>
            </Link>
          ))}
        </nav>
      </section>

      <section aria-labelledby="today-heading" className="container-page mt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="today-heading" className="text-2xl font-bold">
            Today’s menu
          </h2>
          <Link href="/menu" className="font-semibold text-plum-700">
            Full weekly menu
          </Link>
        </div>
        <div className="mt-4">
          {menu.entries.length ? (
            <TodayMenu entries={menu.entries} photos={menu.photos} />
          ) : (
            <p className="card text-navy-700">The weekly menu will appear here once the dining hall publishes it.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="plans-heading" className="mt-12 bg-plum-50 py-10">
        <div className="container-page">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="plans-heading" className="text-2xl font-bold">
              Meal plans and walk-in meals
            </h2>
            <Link href="/meal-plans" className="font-semibold text-plum-700">
              All options
            </Link>
          </div>
          <div className="mt-4">
            <OfferingCards
              entries={offerings.entries.filter((o) => o.kind === 'semester_plan' || o.kind === 'walk_in')}
              phone={phone?.value ?? null}
              whatsapp={whatsapp}
              compact
            />
          </div>
        </div>
      </section>

      <div className={`container-page mt-10 grid gap-6 ${banks.length ? 'lg:grid-cols-3' : ''}`}>
        {banks.length > 0 && <PaymentDetails banks={banks} className="lg:col-span-2" />}
        <section aria-labelledby="visit-heading" className="card border-t-8 border-t-sun-400">
          <h2 id="visit-heading" className="text-2xl font-bold">
            Visit us
          </h2>
          <p className="mt-2 text-navy-700">{site.locationText}</p>
          <p className="mt-1 text-navy-700">Open to {site.servesSentence}.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {phone && (
              <a className="btn-primary no-underline" href={`tel:${phone.value.replace(/\s+/g, '')}`}>
                Call {phone.value}
              </a>
            )}
            <Link href="/contact" className="btn-secondary no-underline">
              Contact and location
            </Link>
            <Link href="/feedback" className="btn-quiet no-underline">
              Give feedback
            </Link>
          </div>
        </section>
      </div>

      {gallery.length > 0 && (
        <section aria-labelledby="gallery-heading" className="mt-12 bg-sun-300/25 py-10">
          <div className="container-page">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="gallery-heading" className="text-2xl font-bold">
                From our kitchen
              </h2>
              <Link href="/gallery" className="font-semibold text-plum-800">
                See the gallery
              </Link>
            </div>
            <div className="mt-4">
              <GallerySlideshow photos={gallery} />
            </div>
          </div>
        </section>
      )}
    </>
  );
}
