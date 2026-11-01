import Link from 'next/link';
import { AnnouncementList } from '@/components/announcement-list';
import { TodayMenu } from '@/components/menu-browser';
import { OfferingCards } from '@/components/offering-cards';
import { GallerySlideshow } from '@/components/gallery-slideshow';
import { PaymentDetails } from '@/components/payment-details';
import { site } from '@/content/site';
import {
  getPublishedAnnouncements,
  getPublishedGallery,
  getPublishedContacts,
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
  const banks = contacts.entries.filter((c) => c.kind === 'bank_account');
  return (
    <>
      <section className="bg-plum-800 text-white">
        <div className="container-page py-14 sm:py-20">
          <p className="text-sm font-semibold tracking-wide text-sun-300 uppercase">{site.university}</p>
          <h1 className="mt-2 max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">{site.name}</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/90">Breakfast, lunch and dinner for {site.servesSentence}.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/menu" className="btn bg-sun-400 text-navy-900 no-underline hover:bg-sun-300">
              See today’s menu
            </Link>
            <Link href="/meal-plans" className="btn border border-white text-white no-underline hover:bg-white/10">
              Compare meal plans
            </Link>
          </div>
        </div>
      </section>

      <AnnouncementList items={announcements} />

      <section aria-labelledby="today-heading" className="container-page mt-12">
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

      <section aria-labelledby="plans-heading" className="container-page mt-14">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="plans-heading" className="text-2xl font-bold">
            Meal plans and walk-in meals
          </h2>
          <Link href="/meal-plans" className="font-semibold text-plum-700">
            All options
          </Link>
        </div>
        <div className="mt-4">
          <OfferingCards entries={offerings.entries} phone={phone?.value ?? null} compact />
        </div>
      </section>

      {banks.length > 0 && (
        <div className="container-page mt-8">
          <PaymentDetails banks={banks} />
        </div>
      )}

      {gallery.length > 0 && (
        <section aria-labelledby="gallery-heading" className="container-page mt-14">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="gallery-heading" className="text-2xl font-bold">
              From our kitchen
            </h2>
            <Link href="/gallery" className="font-semibold text-plum-700">
              See the gallery
            </Link>
          </div>
          <div className="mt-4">
            <GallerySlideshow photos={gallery} />
          </div>
        </section>
      )}

      <section aria-labelledby="visit-heading" className="container-page mt-14">
        <div className="card grid gap-4 sm:grid-cols-2 sm:items-center">
          <div>
            <h2 id="visit-heading" className="text-2xl font-bold">
              Visit us
            </h2>
            <p className="mt-2 text-navy-700">{site.locationText}</p>
            <p className="mt-1 text-navy-700">Open to {site.servesSentence}.</p>
          </div>
          <div className="flex flex-wrap gap-3 sm:justify-end">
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
        </div>
      </section>
    </>
  );
}
