// Decision A-30: Snacks & Drinks products, a versioned section (draft -> verify -> publish),
// Administrators only, prices re-verified after any change (C-13).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTestDb, createUser, bootstrapAdmin, activateAs, expectPgError } from './helpers.js';

let db, su, owner, A, E, admin, editor, anon;
const paths = () => {
  const id = randomUUID();
  return { image_path: `products/${id}.webp`, thumb_path: `products/${id}-thumb.webp` };
};
const addProduct = (c, v, { name = 'Mineral water 500ml', category = 'drinks', price = 1500, p = paths() } = {}) =>
  c.query(
    `INSERT INTO public.product_entries (version_id, category, name, price_ugx, image_path, thumb_path, width, height)
     VALUES ($1, $2, $3, $4, $5, $6, 1600, 1200) RETURNING id`,
    [v, category, name, price, p.image_path, p.thumb_path],
  );
const draft = async (c) => (await c.query(`SELECT public.create_draft('products') AS id`)).rows[0].id;

beforeAll(async () => {
  db = await createTestDb('products');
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

describe('PR products', () => {
  let v1;
  it('PR1 only an Administrator may open a products draft and add products', async () => {
    await expectPgError(editor.query(`SELECT public.create_draft('products')`), '42501');
    await expectPgError(anon.query(`SELECT public.create_draft('products')`), '42501');
    v1 = await draft(admin);
    await expectPgError(addProduct(editor, v1), '42501');
    await addProduct(admin, v1);
    await addProduct(admin, v1, { name: 'Vanilla cone', category: 'ice_cream', price: 3000 });
    await addProduct(admin, v1, { name: 'Samosa', category: 'snacks', price: 1000 });
    await addProduct(admin, v1, { name: 'Chicken and chips', category: 'fast_foods', price: 10000 });
  });

  it('PR2 validation: price, name, duplicate names, app-generated image paths', async () => {
    await expectPgError(addProduct(admin, v1, { name: 'Free item', price: 0 }), '23514');
    await expectPgError(addProduct(admin, v1, { name: 'Huge', price: 1000001 }), '23514');
    await expectPgError(addProduct(admin, v1, { name: ' padded ' }), '23514');
    await expectPgError(addProduct(admin, v1, { name: 'Mineral water 500ml' }), '23505');
    // Same name in a different category is allowed.
    await addProduct(admin, v1, { name: 'Mineral water 500ml', category: 'snacks', price: 1500 });
    await admin.query(
      `DELETE FROM public.product_entries WHERE version_id = $1 AND category = 'snacks' AND name = 'Mineral water 500ml'`,
      [v1],
    );
    await expectPgError(
      addProduct(admin, v1, {
        name: 'Bad path',
        p: { image_path: 'https://evil.example/x.webp', thumb_path: 'products/x-thumb.webp' },
      }),
      '23514',
    );
    await expectPgError(
      addProduct(admin, v1, {
        name: 'Wrong folder',
        p: { image_path: `gallery/${randomUUID()}.webp`, thumb_path: `gallery/${randomUUID()}-thumb.webp` },
      }),
      '23514',
    );
  });

  it('PR3 drafts are private; a draft cannot be published without verification', async () => {
    expect((await anon.query('SELECT count(*)::int n FROM public.product_entries')).rows[0].n).toBe(0);
    await expectPgError(admin.query('SELECT public.publish_version($1)', [v1]), 'P0001');
    await expectPgError(editor.query('SELECT public.verify_version($1)', [v1]), '42501');
  });

  it('PR4 verified products are read-only; publishing makes them public', async () => {
    await admin.query('SELECT public.verify_version($1)', [v1]);
    await expectPgError(
      admin.query(`UPDATE public.product_entries SET price_ugx = 2000 WHERE version_id = $1`, [v1]),
      '42501',
    );
    await expectPgError(addProduct(admin, v1, { name: 'Late addition' }), '42501');
    await admin.query('SELECT public.publish_version($1)', [v1]);
    const { rows } = await anon.query('SELECT category, name, price_ugx FROM public.product_entries ORDER BY name');
    expect(rows).toEqual([
      { category: 'fast_foods', name: 'Chicken and chips', price_ugx: 10000 },
      { category: 'drinks', name: 'Mineral water 500ml', price_ugx: 1500 },
      { category: 'snacks', name: 'Samosa', price_ugx: 1000 },
      { category: 'ice_cream', name: 'Vanilla cone', price_ugx: 3000 },
    ]);
  });

  it('PR5 a price change stays private and needs re-verification before it goes live', async () => {
    const v2 = await draft(admin);
    const { rows: copied } = await su.query(
      'SELECT count(*)::int n FROM public.product_entries WHERE version_id = $1',
      [v2],
    );
    expect(copied[0].n).toBe(4); // new draft starts as a copy of the live catalogue
    await admin.query(
      `UPDATE public.product_entries SET price_ugx = 2000 WHERE version_id = $1 AND name = 'Mineral water 500ml'`,
      [v2],
    );
    await expectPgError(admin.query('SELECT public.publish_version($1)', [v2]), 'P0001');
    let pub = await anon.query(`SELECT price_ugx FROM public.product_entries WHERE name = 'Mineral water 500ml'`);
    expect(pub.rows).toEqual([{ price_ugx: 1500 }]);
    await admin.query('SELECT public.verify_version($1)', [v2]);
    await admin.query('SELECT public.publish_version($1)', [v2]);
    pub = await anon.query(`SELECT price_ugx FROM public.product_entries WHERE name = 'Mineral water 500ml'`);
    expect(pub.rows).toEqual([{ price_ugx: 2000 }]);
  });

  it('PR6 an earlier catalogue can be restored as a new draft (rollback)', async () => {
    const { rows } = await su.query(
      `SELECT id FROM public.content_versions WHERE section = 'products' AND status = 'archived'`,
    );
    const v3 = (await admin.query(`SELECT public.create_draft('products', $1) AS id`, [rows[0].id])).rows[0].id;
    await admin.query('SELECT public.verify_version($1)', [v3]);
    await admin.query('SELECT public.publish_version($1)', [v3]);
    const pub = await anon.query(`SELECT price_ugx FROM public.product_entries WHERE name = 'Mineral water 500ml'`);
    expect(pub.rows).toEqual([{ price_ugx: 1500 }]);
  });

  it('PR7 product changes are audited with the acting Administrator', async () => {
    const { rows } = await su.query(
      `SELECT DISTINCT action, actor_id FROM public.audit_log WHERE table_name = 'product_entries'`,
    );
    expect(rows.map((r) => r.action).sort()).toEqual(['delete', 'insert', 'update']);
    expect(new Set(rows.map((r) => r.actor_id))).toEqual(new Set([A]));
  });

  it('PR8 storage: Administrators may upload into products/, others may not', async () => {
    const up = (c, name) =>
      c.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('menu-photos', $1, auth.uid())`, [name]);
    await up(admin, `products/${randomUUID()}.webp`);
    await up(admin, `meals/${randomUUID()}.webp`); // existing folders still work
    await expectPgError(up(editor, `products/${randomUUID()}.webp`), '42501');
    await expectPgError(up(anon, `products/${randomUUID()}.webp`), '42501');
    await expectPgError(up(admin, `other/${randomUUID()}.webp`), '42501');
  });
});
