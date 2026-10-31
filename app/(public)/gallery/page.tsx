import type { Metadata } from 'next';
import { Photo } from '@/components/photo';
import { getPublishedGallery } from '@/lib/data/public';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Gallery' };

export default async function GalleryPage() {
  const photos = await getPublishedGallery();
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Gallery</h1>
      <p className="mt-2 text-navy-700">A look at the food served at the dining hall.</p>
      {photos.length ? (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((p) => (
            <li key={p.id}>
              <figure>
                <Photo {...p} alt={p.alt_text} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
                {p.caption && <figcaption className="mt-2 text-sm text-navy-700">{p.caption}</figcaption>}
              </figure>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card mt-6 text-navy-700">Photos will appear here soon.</p>
      )}
    </div>
  );
}
