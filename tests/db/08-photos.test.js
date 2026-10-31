// Decision A-19: meal photos (versioned with the menu) and gallery photos, Administrators only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTestDb, createUser, bootstrapAdmin, activateAs, expectPgError } from './helpers.js';

let db, su, owner, A, E, admin, editor, anon;
const p = () => {
  const id = randomUUID();
  return { image_path: `meals/${id}.webp`, thumb_path: `meals/${id}-thumb.webp` };
};
const g = () => {
  const id = randomUUID();
  return { image_path: `gallery/${id}.webp`, thumb_path: `gallery/${id}-thumb.webp` };
};
const addMealPhoto = (c, v, day = 0, meal = 'lunch', paths = p()) =>
  c.query(
    `INSERT INTO public.menu_meal_photos (version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text)
     VALUES ($1, $2, $3, $4, $5, 1600, 1200, 'Plate of pilau rice')`,
    [v, day, meal, paths.image_path, paths.thumb_path],
  );
const addGallery = (c, paths = g()) =>
  c.query(
    `INSERT INTO public.gallery_photos (image_path, thumb_path, width, height, alt_text, caption)
     VALUES ($1, $2, 1600, 1200, 'Chapati and tea', 'Breakfast') RETURNING id`,
    [paths.image_path, paths.thumb_path],
  );

beforeAll(async () => {
  db = await createTestDb('photos');
  su = await db.superuser();
  owner = await db.owner();
  A = await createUser(su, 'admin');
  E = await createUser(su, 'editor');
  await bootstrapAdmin(owner, A);
  admin = await db.api(A);
  await activateAs(admin, E, 'content_editor');
  editor = await db.api(E);
  anon = await db.api(null);
});
afterAll(async () => {
  await db.close();
});

describe('PH meal photos', () => {
  let v1;
  it('PH1 Administrator adds a meal photo to a menu draft; editor cannot', async () => {
    v1 = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    await editor.query(
      `INSERT INTO public.menu_entries (version_id, day_of_week, meal_period, position, name) VALUES ($1, 0, 'lunch', 1, 'PILAU RICE')`,
      [v1],
    );
    await expectPgError(addMealPhoto(editor, v1), '42501');
    await addMealPhoto(admin, v1);
    await expectPgError(addMealPhoto(admin, v1), '23505'); // one photo per meal of a day
  });

  it('PH2 the public cannot see a draft photo, and sees it once the menu is published', async () => {
    expect((await anon.query('SELECT count(*)::int n FROM public.menu_meal_photos')).rows[0].n).toBe(0);
    await editor.query('SELECT public.publish_version($1)', [v1]);
    const { rows } = await anon.query('SELECT alt_text, day_of_week, meal_period FROM public.menu_meal_photos');
    expect(rows).toEqual([{ alt_text: 'Plate of pilau rice', day_of_week: 0, meal_period: 'lunch' }]);
  });

  it('PH3 photos of a published version are read-only, even for Administrators and the owner', async () => {
    await expectPgError(
      admin.query(`UPDATE public.menu_meal_photos SET alt_text = 'changed' WHERE version_id = $1`, [v1]),
      '42501',
    );
    await expectPgError(admin.query(`DELETE FROM public.menu_meal_photos WHERE version_id = $1`, [v1]), '42501');
    await expectPgError(
      owner.query(`UPDATE public.menu_meal_photos SET alt_text = 'changed' WHERE version_id = $1`, [v1]),
      '42501',
    );
  });

  it('PH4 a new draft copies the photos; changing them does not touch the published version', async () => {
    const v2 = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    const { rows } = await su.query('SELECT alt_text FROM public.menu_meal_photos WHERE version_id = $1', [v2]);
    expect(rows).toEqual([{ alt_text: 'Plate of pilau rice' }]);
    await admin.query(`UPDATE public.menu_meal_photos SET alt_text = 'Pilau rice, close up' WHERE version_id = $1`, [
      v2,
    ]);
    const pub = await anon.query('SELECT alt_text FROM public.menu_meal_photos');
    expect(pub.rows).toEqual([{ alt_text: 'Plate of pilau rice' }]);
    await editor.query('SELECT public.discard_draft($1)', [v2]);
  });

  it('PH5 paths must be the app-generated pattern (no arbitrary URLs)', async () => {
    const v3 = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    await expectPgError(
      addMealPhoto(admin, v3, 1, 'dinner', {
        image_path: 'https://evil.example/x.webp',
        thumb_path: 'meals/x-thumb.webp',
      }),
      '23514',
    );
    await expectPgError(
      admin.query(
        `INSERT INTO public.menu_meal_photos (version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text)
         VALUES ($1, 1, 'dinner', $2, $3, 10, 10, 'ab')`,
        [v3, p().image_path, p().thumb_path],
      ),
      '23514',
    ); // alt text too short
    await editor.query('SELECT public.discard_draft($1)', [v3]);
  });
});

describe('GA gallery photos', () => {
  let id;
  it('GA1 Administrator uploads a draft; editor and anon cannot', async () => {
    await expectPgError(addGallery(editor), '42501');
    await expectPgError(addGallery(anon), '42501');
    id = (await addGallery(admin)).rows[0].id;
    expect((await anon.query('SELECT count(*)::int n FROM public.gallery_photos')).rows[0].n).toBe(0);
  });

  it('GA2 only an Administrator can publish; then the public sees it', async () => {
    await expectPgError(editor.query('SELECT public.publish_gallery_photo($1)', [id]), '42501');
    await expectPgError(anon.query('SELECT public.publish_gallery_photo($1)', [id]), '42501');
    await admin.query('SELECT public.publish_gallery_photo($1)', [id]);
    const { rows } = await anon.query('SELECT alt_text, caption FROM public.gallery_photos');
    expect(rows).toEqual([{ alt_text: 'Chapati and tea', caption: 'Breakfast' }]);
  });

  it('GA3 published photos cannot be deleted, only archived; archived ones disappear and are frozen', async () => {
    expect((await admin.query('DELETE FROM public.gallery_photos WHERE id = $1', [id])).rowCount).toBe(0);
    await admin.query('SELECT public.archive_gallery_photo($1)', [id]);
    expect((await anon.query('SELECT count(*)::int n FROM public.gallery_photos')).rows[0].n).toBe(0);
    expect((await admin.query(`UPDATE public.gallery_photos SET caption = 'x' WHERE id = $1`, [id])).rowCount).toBe(0);
  });

  it('GA4 gallery changes are audited', async () => {
    const { rows } = await su.query(
      `SELECT action, actor_id FROM public.audit_log WHERE table_name = 'gallery_photos' AND record_key = $1 ORDER BY id`,
      [id],
    );
    expect(rows.map((r) => r.action)).toEqual(['insert', 'update', 'update']);
    expect(new Set(rows.map((r) => r.actor_id))).toEqual(new Set([A]));
  });
});

describe('ST storage upload policy', () => {
  const upload = (c, name, bucket = 'menu-photos') =>
    c.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ($1, $2, auth.uid())`, [bucket, name]);

  it('ST1 only an active Administrator may upload, only into the app folders of the photo bucket', async () => {
    await upload(admin, `meals/${randomUUID()}.webp`);
    await upload(admin, `gallery/${randomUUID()}.webp`);
    await expectPgError(upload(admin, `other/${randomUUID()}.webp`), '42501');
    await expectPgError(upload(editor, `meals/${randomUUID()}.webp`), '42501');
    await expectPgError(upload(anon, `meals/${randomUUID()}.webp`), '42501');
  });

  it('ST2 a deactivated Administrator loses upload rights immediately', async () => {
    const B = await createUser(su, 'admin2');
    await activateAs(admin, B, 'administrator');
    const b = await db.api(B);
    await upload(b, `meals/${randomUUID()}.webp`);
    await admin.query('SELECT public.deactivate_staff($1)', [B]);
    await expectPgError(upload(b, `meals/${randomUUID()}.webp`), '42501');
  });

  it('ST3 the bucket is public, WebP only, and capped at 2 MB', async () => {
    const { rows } = await su.query(
      `SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'menu-photos'`,
    );
    expect(rows[0]).toEqual({ public: true, file_size_limit: '2097152', allowed_mime_types: ['image/webp'] });
  });
});
