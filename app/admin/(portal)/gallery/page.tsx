import { UploadForm } from '@/components/upload-form';
import { PhotoField } from '@/components/photo-field';
import { Flash, PageTitle, StatusBadge, type SP } from '@/components/admin-ui';
import { Photo } from '@/components/photo';
import { requireStaff } from '@/lib/auth';
import { toGalleryPhoto } from '@/lib/data/public';
import type { GalleryPhoto } from '@/lib/types';
import { archiveGalleryPhoto, deleteGalleryPhoto, publishGalleryPhoto, updateGalleryPhoto } from '../../actions';

export const metadata = { title: 'Gallery' };

export default async function GalleryAdmin({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator']);
  const { data } = await db
    .from('gallery_photos')
    .select('*')
    .order('status')
    .order('sort_order')
    .order('created_at', { ascending: false })
    .limit(120);
  const photos = (data ?? []).map(toGalleryPhoto) as GalleryPhoto[];
  return (
    <>
      <PageTitle title="Gallery" />
      <div className="mb-6 grid gap-3">
        <Flash searchParams={searchParams} />
        <p className="text-sm text-navy-700">
          Photos are resized and their hidden location data is removed on upload. A new photo stays a draft until you
          click Publish; the website shows it within about 30 seconds.
        </p>
      </div>

      <UploadForm kind="gallery" returnTo="/admin/gallery" className="card grid gap-3 sm:grid-cols-2">
        <h2 className="font-bold sm:col-span-2">Add a photo</h2>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="photo">
            Photo (common image formats)
          </label>
          <PhotoField id="photo" required className="" />
        </div>
        <div>
          <label className="field-label" htmlFor="alt_text">
            Describe the photo (for screen readers)
          </label>
          <input id="alt_text" name="alt_text" required minLength={3} maxLength={200} className="field-input" />
        </div>
        <div>
          <label className="field-label" htmlFor="caption">
            Caption (optional, shown under the photo)
          </label>
          <input id="caption" name="caption" maxLength={120} className="field-input" />
        </div>
        <div>
          <label className="field-label" htmlFor="sort_order">
            Order
          </label>
          <input
            id="sort_order"
            name="sort_order"
            type="number"
            min={0}
            max={999}
            defaultValue={0}
            className="field-input"
          />
        </div>
        <div className="self-end">
          <button className="btn-primary" type="submit">
            Upload as draft
          </button>
        </div>
      </UploadForm>

      <ul className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {photos.map((p) => (
          <li key={p.id} className="card">
            <Photo {...p} alt={p.alt_text} sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw" />
            <div className="mt-3 flex items-center gap-2">
              <StatusBadge status={p.status ?? 'draft'} />
            </div>
            {p.status !== 'archived' ? (
              <form action={updateGalleryPhoto} className="mt-3 grid gap-2">
                <input type="hidden" name="id" value={p.id} />
                <label className="text-xs font-semibold" htmlFor={`alt-${p.id}`}>
                  Description
                </label>
                <input
                  id={`alt-${p.id}`}
                  name="alt_text"
                  defaultValue={p.alt_text}
                  required
                  minLength={3}
                  maxLength={200}
                  className="field-input"
                />
                <label className="text-xs font-semibold" htmlFor={`cap-${p.id}`}>
                  Caption
                </label>
                <input
                  id={`cap-${p.id}`}
                  name="caption"
                  defaultValue={p.caption ?? ''}
                  maxLength={120}
                  className="field-input"
                />
                <label className="text-xs font-semibold" htmlFor={`ord-${p.id}`}>
                  Order
                </label>
                <input
                  id={`ord-${p.id}`}
                  name="sort_order"
                  type="number"
                  min={0}
                  max={999}
                  defaultValue={p.sort_order ?? 0}
                  className="field-input"
                />
                <button className="btn-secondary" type="submit">
                  Save details
                </button>
              </form>
            ) : (
              <p className="mt-2 text-sm">{p.caption ?? p.alt_text}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {p.status === 'draft' && (
                <form action={publishGalleryPhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-primary" type="submit">
                    Publish
                  </button>
                </form>
              )}
              {p.status !== 'archived' && (
                <form action={archiveGalleryPhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-secondary" type="submit">
                    Archive
                  </button>
                </form>
              )}
              {p.status === 'draft' && (
                <form action={deleteGalleryPhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-danger" type="submit">
                    Delete draft
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
        {photos.length === 0 && <li className="text-navy-500">No photos yet.</li>}
      </ul>
    </>
  );
}
