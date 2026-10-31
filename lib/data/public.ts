import 'server-only';
import { unstable_cache } from 'next/cache';
import { publicClient } from '@/lib/supabase/server';
import { photoUrl } from '@/lib/photos';
import type {
  Announcement,
  ContactEntry,
  GalleryPhoto,
  MealPhoto,
  MenuEntry,
  OfferingEntry,
  Section,
} from '@/lib/types';

/** Cache tags, used only by the manual "Refresh public website" action. */
export const TAGS = {
  menu: 'menu',
  offerings: 'offerings',
  contacts: 'contacts',
  announcements: 'announcements',
  gallery: 'gallery',
} as const;

/**
 * Decision A-14 (tested by e2e H2): public data refreshes on a short TIME interval instead
 * of being purged on publish. With Next.js 15, an on-demand purge followed by a database
 * outage produced HTTP 500; time-based revalidation keeps serving the last good page when
 * regeneration fails. Published changes appear within about 2 x this interval.
 * Keep in step with `export const revalidate` in the public pages (must be a literal there).
 */
export const PUBLIC_REVALIDATE_SECONDS = 15;

export interface Published<T> {
  publishedAt: string | null;
  entries: T[];
}

// Every read throws on error. A thrown error during background regeneration makes Next.js
// keep the last good page; returning an empty list would instead publish a blank menu.
async function publishedVersion(section: Section): Promise<{ id: string; published_at: string } | null> {
  const { data, error } = await publicClient()
    .from('content_versions')
    .select('id, published_at')
    .eq('section', section)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw new Error(`published ${section} version unavailable: ${error.code ?? error.message}`);
  return data;
}

export interface PublishedMenu extends Published<MenuEntry> {
  photos: MealPhoto[];
}

export const getPublishedMenu = unstable_cache(
  async (): Promise<PublishedMenu> => {
    const v = await publishedVersion('menu');
    if (!v) return { publishedAt: null, entries: [], photos: [] };
    const { data, error } = await publicClient()
      .from('menu_entries')
      .select('id, version_id, day_of_week, meal_period, position, name, source_label, note')
      .eq('version_id', v.id)
      .order('day_of_week')
      .order('position');
    if (error) throw new Error(`menu entries unavailable: ${error.code ?? error.message}`);
    const { data: photos, error: pe } = await publicClient()
      .from('menu_meal_photos')
      .select('id, version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text')
      .eq('version_id', v.id);
    if (pe) throw new Error(`meal photos unavailable: ${pe.code ?? pe.message}`);
    return {
      publishedAt: v.published_at,
      entries: (data ?? []) as MenuEntry[],
      photos: (photos ?? []).map(toMealPhoto),
    };
  },
  ['published-menu'],
  { tags: [TAGS.menu], revalidate: PUBLIC_REVALIDATE_SECONDS },
);

export const getPublishedOfferings = unstable_cache(
  async (): Promise<Published<OfferingEntry>> => {
    const v = await publishedVersion('offerings');
    if (!v) return { publishedAt: null, entries: [] };
    const { data, error } = await publicClient()
      .from('offering_entries')
      .select(
        'id, version_id, code, kind, public_name, price_ugx, price_basis, inclusions_text, show_publicly, sort_order',
      )
      .eq('version_id', v.id)
      .order('sort_order');
    if (error) throw new Error(`offerings unavailable: ${error.code ?? error.message}`);
    return { publishedAt: v.published_at, entries: (data ?? []) as OfferingEntry[] };
  },
  ['published-offerings'],
  { tags: [TAGS.offerings], revalidate: PUBLIC_REVALIDATE_SECONDS },
);

export const getPublishedContacts = unstable_cache(
  async (): Promise<Published<ContactEntry>> => {
    const v = await publishedVersion('contacts');
    if (!v) return { publishedAt: null, entries: [] };
    const { data, error } = await publicClient()
      .from('contact_entries')
      .select('id, version_id, kind, meal_period, label, value, account_name, bank_name, show_publicly, sort_order')
      .eq('version_id', v.id)
      .order('sort_order');
    if (error) throw new Error(`contacts unavailable: ${error.code ?? error.message}`);
    return { publishedAt: v.published_at, entries: (data ?? []) as ContactEntry[] };
  },
  ['published-contacts'],
  { tags: [TAGS.contacts], revalidate: PUBLIC_REVALIDATE_SECONDS },
);

/** Published announcements; the start/end window is applied in the browser (v3 §5.4). */
export const getPublishedAnnouncements = unstable_cache(
  async (): Promise<Announcement[]> => {
    const { data, error } = await publicClient()
      .from('announcements')
      .select('id, title, body, starts_at, ends_at, status')
      .eq('status', 'published')
      .order('starts_at', { ascending: false })
      .limit(20);
    if (error) throw new Error(`announcements unavailable: ${error.code ?? error.message}`);
    return (data ?? []) as Announcement[];
  },
  ['published-announcements'],
  { tags: [TAGS.announcements], revalidate: PUBLIC_REVALIDATE_SECONDS },
);

type PhotoRow = { image_path: string; thumb_path: string };
export function toMealPhoto(r: PhotoRow & Omit<MealPhoto, 'url' | 'thumbUrl'>): MealPhoto {
  const { image_path, thumb_path, ...rest } = r;
  return { ...rest, url: photoUrl(image_path), thumbUrl: photoUrl(thumb_path) };
}
export function toGalleryPhoto(r: PhotoRow & Omit<GalleryPhoto, 'url' | 'thumbUrl'>): GalleryPhoto {
  const { image_path, thumb_path, ...rest } = r;
  return { ...rest, url: photoUrl(image_path), thumbUrl: photoUrl(thumb_path) };
}

/** Published gallery photos, newest first within the chosen order. */
export const getPublishedGallery = unstable_cache(
  async (): Promise<GalleryPhoto[]> => {
    const { data, error } = await publicClient()
      .from('gallery_photos')
      .select('id, image_path, thumb_path, width, height, alt_text, caption, sort_order')
      .eq('status', 'published')
      .order('sort_order')
      .order('published_at', { ascending: false })
      .limit(60);
    if (error) throw new Error(`gallery unavailable: ${error.code ?? error.message}`);
    return (data ?? []).map(toGalleryPhoto);
  },
  ['published-gallery'],
  { tags: [TAGS.gallery], revalidate: PUBLIC_REVALIDATE_SECONDS },
);
