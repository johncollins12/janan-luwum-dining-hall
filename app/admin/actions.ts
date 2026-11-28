'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireStaff } from '@/lib/auth';
import { friendlyDbError } from '@/lib/errors';
import { newPasswordSchema, passwordErrorMessage } from '@/lib/password';
import { checkUpload, processPhoto, storePhoto } from '@/lib/photos';
import type { Section } from '@/lib/types';

// ---------------------------------------------------------------------------
// Helpers. Every action runs as the signed-in staff member, so RLS and the
// database functions enforce their real role; requireStaff is only for UX.
// ---------------------------------------------------------------------------
type DbError = { code?: string; message?: string; hint?: string } | null;

function back(path: string, kind: 'notice' | 'error', message: string): never {
  const sep = path.includes('?') ? '&' : '?';
  redirect(`${path}${sep}${kind}=${encodeURIComponent(message)}`);
}
function check(path: string, error: DbError) {
  if (error) back(path, 'error', friendlyDbError(error));
}
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const opt = (f: FormData, k: string) => {
  const v = str(f, k);
  return v === '' ? null : v;
};
const uuid = z.uuid();
const SECTION_PATH: Record<Section, string> = {
  menu: '/admin/menu',
  offerings: '/admin/offerings',
  contacts: '/admin/contacts',
  products: '/admin/products',
};
const sectionSchema = z.enum(['menu', 'offerings', 'contacts', 'products']);

function parseOr<T>(path: string, schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) back(path, 'error', r.error.issues[0]?.message ?? 'Check the values entered.');
  return r.data;
}

// ---------------------------------------------------------------------------
// Content versions (v3 section 4)
// ---------------------------------------------------------------------------
export async function createDraft(form: FormData) {
  const section = parseOr('/admin', sectionSchema, str(form, 'section'));
  const source = opt(form, 'source');
  const path = SECTION_PATH[section];
  const { db } = await requireStaff();
  const { error } = await db.rpc('create_draft', {
    p_section: section,
    p_source: source ? parseOr(path, uuid, source) : null,
  });
  check(path, error);
  back(
    path,
    'notice',
    source
      ? 'A new draft was created from that earlier version.'
      : 'Draft created. The public site is unchanged until you publish.',
  );
}

export async function discardDraft(form: FormData) {
  const section = parseOr('/admin', sectionSchema, str(form, 'section'));
  const path = SECTION_PATH[section];
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff();
  const { error } = await db.rpc('discard_draft', { p_id: id });
  check(path, error);
  back(path, 'notice', 'Draft discarded.');
}

export async function verifyVersion(form: FormData) {
  const section = parseOr('/admin', sectionSchema, str(form, 'section'));
  const path = SECTION_PATH[section];
  const id = parseOr(path, uuid, str(form, 'id'));
  if (form.get('confirm') !== 'on') back(path, 'error', 'Tick the confirmation box to verify.');
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc('verify_version', { p_id: id });
  check(path, error);
  back(path, 'notice', 'Verified. It is now read-only and can be published.');
}

export async function reopenVersion(form: FormData) {
  const section = parseOr('/admin', sectionSchema, str(form, 'section'));
  const path = SECTION_PATH[section];
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc('reopen_version', { p_id: id });
  check(path, error);
  back(path, 'notice', 'Reopened for editing. It must be verified again before publishing.');
}

export async function publishVersion(form: FormData) {
  const section = parseOr('/admin', sectionSchema, str(form, 'section'));
  const path = SECTION_PATH[section];
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff();
  if (section === 'menu') {
    // Editorial guard: seeded items still awaiting a management answer cannot go live.
    const { data, error } = await db
      .from('menu_entries')
      .select('id')
      .eq('version_id', id)
      .ilike('note', 'CONFIRM:%')
      .limit(1);
    check(path, error);
    if (data && data.length)
      back(path, 'error', 'Some items are still marked CONFIRM. Resolve or remove those notes before publishing.');
  }
  const { error } = await db.rpc('publish_version', { p_id: id });
  check(path, error);
  // A-14: no purge here; the public site picks this up within about 30 seconds.
  back(path, 'notice', 'Published. The public website will show this version within about 30 seconds.');
}

export async function refreshPublicSite() {
  await requireStaff(['administrator', 'content_editor']);
  // Manual, immediate refresh. Use only while the database is healthy: a purge followed by
  // an outage shows an error page until the database returns (decision A-14).
  revalidatePath('/', 'layout');
  back('/admin', 'notice', 'The public website has been refreshed from the published content.');
}

// ---------------------------------------------------------------------------
// Menu entries
// ---------------------------------------------------------------------------
const menuEntry = z.object({
  day_of_week: z.coerce.number().int().min(0).max(6),
  meal_period: z.enum(['breakfast', 'lunch', 'dinner']),
  name: z.string().trim().min(1, 'Enter the item name.').max(80, 'Item names can be at most 80 characters.'),
  source_label: z.string().trim().max(20).nullable(),
  note: z.string().trim().max(120, 'Notes can be at most 120 characters.').nullable(),
});

export async function addMenuEntry(form: FormData) {
  const path = '/admin/menu';
  const version_id = parseOr(path, uuid, str(form, 'version_id'));
  const v = parseOr(path, menuEntry, {
    day_of_week: str(form, 'day_of_week'),
    meal_period: str(form, 'meal_period'),
    name: str(form, 'name'),
    source_label: opt(form, 'source_label'),
    note: opt(form, 'note'),
  });
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { data: last } = await db
    .from('menu_entries')
    .select('position')
    .eq('version_id', version_id)
    .eq('day_of_week', v.day_of_week)
    .eq('meal_period', v.meal_period)
    .order('position', { ascending: false })
    .limit(1);
  const position = (last?.[0]?.position ?? 0) + 1;
  const { error } = await db.from('menu_entries').insert({ ...v, version_id, position });
  check(path, error);
  back(`${path}?day=${v.day_of_week}`, 'notice', 'Item added to the draft.');
}

export async function updateMenuEntry(form: FormData) {
  const path = '/admin/menu';
  const id = parseOr(path, uuid, str(form, 'id'));
  const day = str(form, 'day_of_week');
  const v = parseOr(path, menuEntry.pick({ name: true, source_label: true, note: true }), {
    name: str(form, 'name'),
    source_label: opt(form, 'source_label'),
    note: opt(form, 'note'),
  });
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { error } = await db.from('menu_entries').update(v).eq('id', id);
  check(path, error);
  back(`${path}?day=${day}`, 'notice', 'Item saved.');
}

export async function deleteMenuEntry(form: FormData) {
  const path = '/admin/menu';
  const id = parseOr(path, uuid, str(form, 'id'));
  const day = str(form, 'day_of_week');
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { error } = await db.from('menu_entries').delete().eq('id', id);
  check(path, error);
  back(`${path}?day=${day}`, 'notice', 'Item removed from the draft.');
}

/** Swaps an item with its neighbour. Runs on a draft only, so intermediate states are never public. */
export async function moveMenuEntry(form: FormData) {
  const path = '/admin/menu';
  const id = parseOr(path, uuid, str(form, 'id'));
  const dir = str(form, 'dir') === 'up' ? 'up' : 'down';
  const day = str(form, 'day_of_week');
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { data: me, error: e1 } = await db
    .from('menu_entries')
    .select('id, version_id, day_of_week, meal_period, position')
    .eq('id', id)
    .single();
  check(path, e1);
  let q = db
    .from('menu_entries')
    .select('id, position')
    .eq('version_id', me!.version_id)
    .eq('day_of_week', me!.day_of_week)
    .eq('meal_period', me!.meal_period);
  q =
    dir === 'up'
      ? q.lt('position', me!.position).order('position', { ascending: false })
      : q.gt('position', me!.position).order('position');
  const { data: other } = await q.limit(1);
  const n = other?.[0];
  if (!n) back(`${path}?day=${day}`, 'notice', 'Already at the end of the list.');
  for (const [rid, pos] of [
    [me!.id, 32000],
    [n.id, me!.position],
    [me!.id, n.position],
  ] as const) {
    const { error } = await db.from('menu_entries').update({ position: pos }).eq('id', rid);
    check(path, error);
  }
  back(`${path}?day=${day}`, 'notice', 'Order updated.');
}

// ---------------------------------------------------------------------------
// Offerings (Administrator only; verification required before publication)
// ---------------------------------------------------------------------------
const offeringSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z0-9-]{2,20}$/, 'Codes use capital letters, digits and hyphens (2–20).'),
  kind: z.enum(['semester_plan', 'walk_in', 'snacks', 'takeaway']),
  dev_label: z.string().trim().min(1, 'Enter an internal label.').max(60),
  public_name: z.string().trim().max(60).nullable(),
  price_ugx: z.coerce.number().int().min(0).max(10_000_000).nullable(),
  price_basis: z.enum(['per_semester', 'per_meal']).nullable(),
  inclusions_text: z.string().trim().min(1, 'Describe what is included.').max(200),
  show_publicly: z.boolean(),
  sort_order: z.coerce.number().int().min(0).max(999),
});

function offeringFrom(form: FormData) {
  const price = str(form, 'price_ugx').replace(/[\s,]/g, '');
  return {
    code: str(form, 'code').toUpperCase(),
    kind: str(form, 'kind'),
    dev_label: str(form, 'dev_label'),
    public_name: opt(form, 'public_name'),
    price_ugx: price === '' ? null : price,
    price_basis: opt(form, 'price_basis'),
    inclusions_text: str(form, 'inclusions_text'),
    show_publicly: form.get('show_publicly') === 'on',
    sort_order: str(form, 'sort_order') || '0',
  };
}

export async function saveOffering(form: FormData) {
  const path = '/admin/offerings';
  const v = parseOr(path, offeringSchema, offeringFrom(form));
  const id = opt(form, 'id');
  const { db } = await requireStaff(['administrator']);
  const { error } = id
    ? await db
        .from('offering_entries')
        .update(v)
        .eq('id', parseOr(path, uuid, id))
    : await db.from('offering_entries').insert({ ...v, version_id: parseOr(path, uuid, str(form, 'version_id')) });
  check(path, error);
  back(path, 'notice', id ? 'Offering saved in the draft.' : 'Offering added to the draft.');
}

export async function deleteOffering(form: FormData) {
  const path = '/admin/offerings';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('offering_entries').delete().eq('id', id);
  check(path, error);
  back(path, 'notice', 'Offering removed from the draft.');
}

// ---------------------------------------------------------------------------
// Contacts (Administrator only; verification required before publication)
// ---------------------------------------------------------------------------
const contactSchema = z.object({
  kind: z.enum(['phone', 'whatsapp', 'email', 'location', 'opening_hours', 'service_hours', 'bank_account']),
  meal_period: z.enum(['breakfast', 'lunch', 'dinner']).nullable(),
  label: z.string().trim().min(1, 'Enter a label.').max(60),
  value: z.string().trim().min(1, 'Enter the value.').max(200),
  account_name: z.string().trim().max(100).nullable(),
  bank_name: z.string().trim().max(60).nullable(),
  show_publicly: z.boolean(),
  sort_order: z.coerce.number().int().min(0).max(999),
});

export async function saveContact(form: FormData) {
  const path = '/admin/contacts';
  const v = parseOr(path, contactSchema, {
    kind: str(form, 'kind'),
    meal_period: opt(form, 'meal_period'),
    label: str(form, 'label'),
    value: str(form, 'value'),
    account_name: opt(form, 'account_name'),
    bank_name: opt(form, 'bank_name'),
    show_publicly: form.get('show_publicly') === 'on',
    sort_order: str(form, 'sort_order') || '0',
  });
  const id = opt(form, 'id');
  const { db } = await requireStaff(['administrator']);
  const { error } = id
    ? await db
        .from('contact_entries')
        .update(v)
        .eq('id', parseOr(path, uuid, id))
    : await db.from('contact_entries').insert({ ...v, version_id: parseOr(path, uuid, str(form, 'version_id')) });
  check(path, error);
  back(path, 'notice', id ? 'Contact saved in the draft.' : 'Contact added to the draft.');
}

export async function deleteContact(form: FormData) {
  const path = '/admin/contacts';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('contact_entries').delete().eq('id', id);
  check(path, error);
  back(path, 'notice', 'Contact removed from the draft.');
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------
const announcementSchema = z
  .object({
    title: z.string().trim().min(1, 'Enter a title.').max(120),
    body: z.string().trim().min(1, 'Enter the announcement text.').max(2000),
    starts_at: z.iso.datetime({ offset: true }),
    ends_at: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine((a) => !a.ends_at || Date.parse(a.ends_at) > Date.parse(a.starts_at), {
    message: 'The end must be after the start.',
  });

/** datetime-local inputs carry no zone; staff enter Kampala time (UTC+3, no daylight saving). */
function kampala(v: string | null): string | null {
  return v ? `${v.length === 16 ? v + ':00' : v}+03:00` : null;
}

export async function saveAnnouncement(form: FormData) {
  const path = '/admin/announcements';
  const v = parseOr(path, announcementSchema, {
    title: str(form, 'title'),
    body: str(form, 'body'),
    starts_at: kampala(opt(form, 'starts_at')) ?? new Date().toISOString(),
    ends_at: kampala(opt(form, 'ends_at')),
  });
  const id = opt(form, 'id');
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { error } = id
    ? await db
        .from('announcements')
        .update(v)
        .eq('id', parseOr(path, uuid, id))
    : await db.from('announcements').insert(v);
  check(path, error);
  back(path, 'notice', id ? 'Announcement saved.' : 'Announcement saved as a draft.');
}

async function announcementRpc(form: FormData, fn: 'publish_announcement' | 'archive_announcement', done: string) {
  const path = '/admin/announcements';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { error } = await db.rpc(fn, { p_id: id });
  check(path, error);
  back(path, 'notice', `${done} The website updates within about 30 seconds.`);
}
export async function publishAnnouncement(form: FormData) {
  await announcementRpc(form, 'publish_announcement', 'Announcement published.');
}
export async function archiveAnnouncement(form: FormData) {
  await announcementRpc(form, 'archive_announcement', 'Announcement archived; it no longer appears on the site.');
}
export async function deleteAnnouncement(form: FormData) {
  const path = '/admin/announcements';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { error, count } = await db.from('announcements').delete({ count: 'exact' }).eq('id', id);
  check(path, error);
  back(
    path,
    count ? 'notice' : 'error',
    count ? 'Draft deleted.' : 'Only drafts can be deleted; archive a published announcement instead.',
  );
}

// ---------------------------------------------------------------------------
// Feedback review
// ---------------------------------------------------------------------------
export async function updateFeedback(form: FormData) {
  const id = parseOr('/admin/feedback', uuid, str(form, 'id'));
  const path = `/admin/feedback/${id}`;
  const v = parseOr(
    path,
    z.object({
      status: z.enum(['new', 'in_review', 'resolved', 'archived']),
      internal_note: z.string().trim().max(2000, 'Notes can be at most 2,000 characters.').nullable(),
    }),
    { status: str(form, 'status'), internal_note: opt(form, 'internal_note') },
  );
  const { db } = await requireStaff(['administrator', 'feedback_reviewer']);
  const { error } = await db.from('feedback_submissions').update(v).eq('id', id);
  check(path, error);
  back(path, 'notice', 'Feedback updated.');
}

export async function deleteFeedback(form: FormData) {
  const id = parseOr('/admin/feedback', uuid, str(form, 'id'));
  if (form.get('confirm') !== 'on') back(`/admin/feedback/${id}`, 'error', 'Tick the confirmation box to delete.');
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('feedback_submissions').delete().eq('id', id);
  check(`/admin/feedback/${id}`, error);
  back('/admin/feedback', 'notice', 'Feedback deleted permanently.');
}

// ---------------------------------------------------------------------------
// Staff (Administrator) and own profile
// ---------------------------------------------------------------------------
const roleSchema = z.enum(['administrator', 'content_editor', 'feedback_reviewer']);

export async function activateStaff(form: FormData) {
  const path = '/admin/staff';
  const id = parseOr(path, uuid, str(form, 'id'));
  const role = parseOr(path, roleSchema, str(form, 'role'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc('activate_staff', { p_id: id, p_role: role });
  check(path, error);
  back(path, 'notice', 'Account activated.');
}

export async function setStaffRole(form: FormData) {
  const path = '/admin/staff';
  const id = parseOr(path, uuid, str(form, 'id'));
  const role = parseOr(path, roleSchema, str(form, 'role'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc('set_staff_role', { p_id: id, p_role: role });
  check(path, error);
  back(path, 'notice', 'Role updated.');
}

export async function deactivateStaff(form: FormData) {
  const path = '/admin/staff';
  const id = parseOr(path, uuid, str(form, 'id'));
  if (form.get('confirm') !== 'on')
    back(path, 'error', 'Tick the confirmation box to deactivate. This cannot be undone in the portal.');
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc('deactivate_staff', { p_id: id });
  check(path, error);
  back(path, 'notice', 'Account deactivated.');
}

export async function updateOwnName(form: FormData) {
  const path = '/admin/account';
  const name = parseOr(path, z.string().trim().min(1, 'Enter your name.').max(100), str(form, 'full_name'));
  const { db, user } = await requireStaff();
  const { error } = await db.from('staff_profiles').update({ full_name: name }).eq('id', user.id);
  check(path, error);
  back(path, 'notice', 'Name updated.');
}

// ---------------------------------------------------------------------------
// Photos (decision A-19): Administrators only. Files are validated by content, re-encoded
// (which strips EXIF/GPS) and stored under random names; database rows decide visibility.
// ---------------------------------------------------------------------------
const altSchema = z
  .string()
  .trim()
  .min(3, 'Describe the photo in at least 3 characters (for screen readers).')
  .max(200);

export async function uploadMealPhoto(form: FormData) {
  const day = str(form, 'day_of_week');
  const path = `/admin/menu?day=${day}`;
  const version_id = parseOr(path, uuid, str(form, 'version_id'));
  const meal_period = parseOr(path, z.enum(['breakfast', 'lunch', 'dinner']), str(form, 'meal_period'));
  const day_of_week = parseOr(path, z.coerce.number().int().min(0).max(6), day);
  const alt_text = parseOr(path, altSchema, str(form, 'alt_text'));
  const { db } = await requireStaff(['administrator']);
  const file = await checkUpload(form.get('photo'));
  if (!file.ok) back(path, 'error', file.message);
  let processed;
  try {
    processed = await processPhoto(file.bytes, { landscape: true });
  } catch {
    back(path, 'error', 'That file could not be read as a photo.');
  }
  const stored = await storePhoto(db, 'meals', processed);
  if (!stored.ok) back(path, 'error', 'The photo could not be stored. Please try again.');
  // One photo per meal: replace any existing one in this draft.
  const { error: delErr } = await db
    .from('menu_meal_photos')
    .delete()
    .eq('version_id', version_id)
    .eq('day_of_week', day_of_week)
    .eq('meal_period', meal_period);
  check(path, delErr);
  const { error } = await db.from('menu_meal_photos').insert({
    version_id,
    day_of_week,
    meal_period,
    alt_text,
    image_path: stored.imagePath,
    thumb_path: stored.thumbPath,
    width: processed.width,
    height: processed.height,
  });
  check(path, error);
  back(path, 'notice', 'Photo added to the draft. It goes live when the menu is published.');
}

export async function removeMealPhoto(form: FormData) {
  const path = `/admin/menu?day=${str(form, 'day_of_week')}`;
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('menu_meal_photos').delete().eq('id', id);
  check(path, error);
  back(path, 'notice', 'Photo removed from the draft.');
}

export async function uploadGalleryPhoto(form: FormData) {
  const path = '/admin/gallery';
  const v = parseOr(
    path,
    z.object({
      alt_text: altSchema,
      caption: z.string().trim().max(120, 'Captions can be at most 120 characters.').nullable(),
      sort_order: z.coerce.number().int().min(0).max(999),
    }),
    { alt_text: str(form, 'alt_text'), caption: opt(form, 'caption'), sort_order: str(form, 'sort_order') || '0' },
  );
  const { db } = await requireStaff(['administrator']);
  const file = await checkUpload(form.get('photo'));
  if (!file.ok) back(path, 'error', file.message);
  let processed;
  try {
    processed = await processPhoto(file.bytes);
  } catch {
    back(path, 'error', 'That file could not be read as a photo.');
  }
  const stored = await storePhoto(db, 'gallery', processed);
  if (!stored.ok) back(path, 'error', 'The photo could not be stored. Please try again.');
  const { error } = await db.from('gallery_photos').insert({
    ...v,
    image_path: stored.imagePath,
    thumb_path: stored.thumbPath,
    width: processed.width,
    height: processed.height,
  });
  check(path, error);
  back(path, 'notice', 'Photo saved as a draft. Click Publish to show it on the website.');
}

export async function updateGalleryPhoto(form: FormData) {
  const path = '/admin/gallery';
  const id = parseOr(path, uuid, str(form, 'id'));
  const v = parseOr(
    path,
    z.object({
      alt_text: altSchema,
      caption: z.string().trim().max(120).nullable(),
      sort_order: z.coerce.number().int().min(0).max(999),
    }),
    { alt_text: str(form, 'alt_text'), caption: opt(form, 'caption'), sort_order: str(form, 'sort_order') || '0' },
  );
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('gallery_photos').update(v).eq('id', id);
  check(path, error);
  back(path, 'notice', 'Photo details saved.');
}

async function galleryRpc(form: FormData, fn: 'publish_gallery_photo' | 'archive_gallery_photo', done: string) {
  const path = '/admin/gallery';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.rpc(fn, { p_id: id });
  check(path, error);
  back(path, 'notice', `${done} The website updates within about 30 seconds.`);
}
export async function publishGalleryPhoto(form: FormData) {
  await galleryRpc(form, 'publish_gallery_photo', 'Photo published.');
}
export async function archiveGalleryPhoto(form: FormData) {
  await galleryRpc(form, 'archive_gallery_photo', 'Photo archived; it no longer appears on the site.');
}
export async function deleteGalleryPhoto(form: FormData) {
  const path = '/admin/gallery';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error, count } = await db.from('gallery_photos').delete({ count: 'exact' }).eq('id', id);
  check(path, error);
  back(
    path,
    count ? 'notice' : 'error',
    count ? 'Draft photo deleted.' : 'Only draft photos can be deleted; archive a published photo instead.',
  );
}

/** Change own password (A-29): the current password is checked first. */
export async function changePassword(form: FormData) {
  const path = '/admin/account';
  const current = String(form.get('current') ?? '');
  const parsed = newPasswordSchema.safeParse({
    password: String(form.get('password') ?? ''),
    confirm: String(form.get('confirm') ?? ''),
  });
  if (!parsed.success) back(path, 'error', parsed.error.issues[0]?.message ?? 'Check the new password.');
  const { db, user } = await requireStaff();
  if (!user.email || !current) back(path, 'error', 'Enter your current password.');
  const { error: wrong } = await db.auth.signInWithPassword({ email: user.email, password: current });
  if (wrong) back(path, 'error', 'Your current password is not correct.');
  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) back(path, 'error', passwordErrorMessage(error));
  back(path, 'notice', 'Your password has been changed.');
}

// ---------------------------------------------------------------------------
// Snacks & Drinks products (A-30): Administrators only, versioned with verification.
// ---------------------------------------------------------------------------
const productSchema = z.object({
  category: z.enum(['snacks', 'drinks', 'ice_cream', 'fast_foods'], {
    message: 'Choose Snacks, Drinks, Ice cream or Fast Foods (On Order).',
  }),
  name: z.string().trim().min(2, 'Enter the product name.').max(80, 'Product names can be at most 80 characters.'),
  price_ugx: z.coerce
    .number({ message: 'Enter the price in UGX, for example 1500.' })
    .int('Enter a whole number of shillings.')
    .min(1, 'Enter the price in UGX, for example 1500.')
    .max(1_000_000, 'Prices can be at most UGX 1,000,000.'),
  sort_order: z.coerce.number().int().min(0).max(999),
});

function productFrom(form: FormData) {
  return {
    category: str(form, 'category'),
    name: str(form, 'name'),
    price_ugx: str(form, 'price_ugx').replace(/[\s,]/g, ''),
    sort_order: str(form, 'sort_order') || '0',
  };
}

/** Validates, re-encodes (4:3 landscape, metadata removed) and stores a product photo. */
async function productPhoto(
  path: string,
  db: Awaited<ReturnType<typeof requireStaff>>['db'],
  file: FormDataEntryValue | null,
) {
  const checked = await checkUpload(file);
  if (!checked.ok) back(path, 'error', checked.message);
  let processed;
  try {
    processed = await processPhoto(checked.bytes, { landscape: true });
  } catch {
    back(path, 'error', 'That file could not be read as a photo.');
  }
  const stored = await storePhoto(db, 'products', processed);
  if (!stored.ok) back(path, 'error', 'The photo could not be stored. Please try again.');
  return {
    image_path: stored.imagePath,
    thumb_path: stored.thumbPath,
    width: processed.width,
    height: processed.height,
  };
}

export async function addProduct(form: FormData) {
  const path = '/admin/products';
  const version_id = parseOr(path, uuid, str(form, 'version_id'));
  const v = parseOr(path, productSchema, productFrom(form));
  const { db } = await requireStaff(['administrator']);
  const photo = await productPhoto(path, db, form.get('photo'));
  const { error } = await db.from('product_entries').insert({ ...v, ...photo, version_id });
  if (error?.code === '23505') back(path, 'error', `There is already a product called "${v.name}" in that section.`);
  check(path, error);
  back(path, 'notice', 'Product added to the draft. Verify and publish to show it on the website.');
}

export async function updateProduct(form: FormData) {
  const path = '/admin/products';
  const id = parseOr(path, uuid, str(form, 'id'));
  const v = parseOr(path, productSchema, productFrom(form));
  const { db } = await requireStaff(['administrator']);
  const file = form.get('photo');
  const newPhoto = file instanceof File && file.size > 0 ? await productPhoto(path, db, file) : {};
  const { error } = await db
    .from('product_entries')
    .update({ ...v, ...newPhoto })
    .eq('id', id);
  if (error?.code === '23505') back(path, 'error', `There is already a product called "${v.name}" in that section.`);
  check(path, error);
  back(path, 'notice', 'Product saved in the draft.');
}

export async function deleteProduct(form: FormData) {
  const path = '/admin/products';
  const id = parseOr(path, uuid, str(form, 'id'));
  const { db } = await requireStaff(['administrator']);
  const { error } = await db.from('product_entries').delete().eq('id', id);
  check(path, error);
  back(path, 'notice', 'Product removed from the draft.');
}
