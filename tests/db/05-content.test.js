// Acceptance item 7 (failed publication) plus the approved A-3 content model.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  createTestDb,
  createUser,
  bootstrapAdmin,
  activateAs,
  expectPgError,
  backendPid,
  waitUntilBlocked,
} from './helpers.js';

let db, su, owner, A, E, R, admin, editor, reviewer, anon;

beforeAll(async () => {
  db = await createTestDb('content');
  su = await db.superuser();
  owner = await db.owner();
  A = await createUser(su, 'admin');
  E = await createUser(su, 'editor');
  R = await createUser(su, 'reviewer');
  await bootstrapAdmin(owner, A);
  admin = await db.api(A);
  await activateAs(admin, E, 'content_editor');
  await activateAs(admin, R, 'feedback_reviewer');
  editor = await db.api(E);
  reviewer = await db.api(R);
  anon = await db.api(null);
});
afterAll(async () => {
  await db.close();
});

const publicMenu = async () =>
  (await anon.query(`SELECT m.day_of_week, m.meal_period, m.name FROM public.menu_entries m ORDER BY 1, 2, m.position`))
    .rows;
const versionRow = async (id) => (await su.query('SELECT * FROM public.content_versions WHERE id = $1', [id])).rows[0];
const addMenu = (c, v, day, meal, pos, name) =>
  c.query(
    `INSERT INTO public.menu_entries (version_id, day_of_week, meal_period, position, name) VALUES ($1, $2, $3, $4, $5)`,
    [v, day, meal, pos, name],
  );

let menuV1, menuV2;

describe('P menu draft and publish', () => {
  it('P1 editor builds a draft; the public sees nothing yet', async () => {
    menuV1 = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    await addMenu(editor, menuV1, 0, 'breakfast', 1, 'AFRICAN TEA');
    await addMenu(editor, menuV1, 0, 'lunch', 1, 'PILAU RICE');
    expect(await publicMenu()).toEqual([]);
  });

  it('P11 completeness rule is OFF pending O-11: a partial menu can be published', async () => {
    expect((await su.query('SELECT public.cfg_menu_requires_all_slots() v')).rows[0].v).toBe(false);
    await editor.query('SELECT public.publish_version($1)', [menuV1]);
    expect((await publicMenu()).map((r) => r.name)).toEqual(['AFRICAN TEA', 'PILAU RICE']);
    expect((await versionRow(menuV1)).published_by).toBe(E);
  });

  it('P3 editing a new draft does not change the public menu until it is published', async () => {
    menuV2 = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    expect((await versionRow(menuV2)).based_on_version_id).toBe(menuV1);
    await editor.query(
      `UPDATE public.menu_entries SET name = 'BLACK TEA' WHERE version_id = $1 AND meal_period = 'breakfast'`,
      [menuV2],
    );
    expect((await publicMenu()).map((r) => r.name)).toEqual(['AFRICAN TEA', 'PILAU RICE']);
    // Preview: staff read the draft directly.
    const { rows } = await editor.query(
      `SELECT name FROM public.menu_entries WHERE version_id = $1 ORDER BY meal_period`,
      [menuV2],
    );
    expect(rows.map((r) => r.name)).toEqual(['BLACK TEA', 'PILAU RICE']);
  });

  it('P4a failed publication (validation) leaves the previous version published and public', async () => {
    const empty = (await su.query(`SELECT count(*)::int n FROM public.menu_entries WHERE version_id = $1`, [menuV2]))
      .rows[0].n;
    expect(empty).toBe(2);
    await editor.query('DELETE FROM public.menu_entries WHERE version_id = $1', [menuV2]);
    await expectPgError(editor.query('SELECT public.publish_version($1)', [menuV2]), 'P0001');
    expect((await versionRow(menuV1)).status).toBe('published');
    expect((await versionRow(menuV2)).status).toBe('draft');
    expect((await publicMenu()).map((r) => r.name)).toEqual(['AFRICAN TEA', 'PILAU RICE']);
    await addMenu(editor, menuV2, 0, 'breakfast', 1, 'BLACK TEA');
    await addMenu(editor, menuV2, 0, 'lunch', 1, 'PILAU RICE');
  });

  it('P4b failure after the archive step (step 5) rolls everything back; previous version intact', async () => {
    await owner.query(`
      CREATE FUNCTION public.zz_fail_publish() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.status = 'published' AND NEW.label = 'FAIL_AT_STEP_5' THEN
          RAISE EXCEPTION 'injected failure at step 5' USING ERRCODE = 'XX000';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER b99_zz_fail BEFORE UPDATE ON public.content_versions
        FOR EACH ROW EXECUTE FUNCTION public.zz_fail_publish();`);
    await owner.query(`UPDATE public.content_versions SET label = 'FAIL_AT_STEP_5' WHERE id = $1`, [menuV2]);
    try {
      await expectPgError(editor.query('SELECT public.publish_version($1)', [menuV2]), 'XX000');
      const v1 = await versionRow(menuV1);
      expect([v1.status, v1.archived_at]).toEqual(['published', null]);
      expect((await versionRow(menuV2)).status).toBe('draft');
      expect((await publicMenu()).map((r) => r.name)).toEqual(['AFRICAN TEA', 'PILAU RICE']);
    } finally {
      await owner.query('DROP TRIGGER b99_zz_fail ON public.content_versions; DROP FUNCTION public.zz_fail_publish();');
      await owner.query(`UPDATE public.content_versions SET label = NULL WHERE id = $1`, [menuV2]);
    }
  });

  it('P2 successful publication swaps versions atomically', async () => {
    await editor.query('SELECT public.publish_version($1)', [menuV2]);
    expect((await versionRow(menuV1)).status).toBe('archived');
    expect((await versionRow(menuV2)).status).toBe('published');
    expect((await publicMenu()).map((r) => r.name)).toEqual(['BLACK TEA', 'PILAU RICE']);
    const { rows } = await su.query(
      `SELECT count(*)::int n FROM public.content_versions WHERE section = 'menu' AND status = 'published'`,
    );
    expect(rows[0].n).toBe(1);
  });

  it('P5 entries of published and archived versions are read-only, even for the owner', async () => {
    await expectPgError(
      editor.query(`UPDATE public.menu_entries SET name = 'X' WHERE version_id = $1`, [menuV2]),
      '42501',
    );
    await expectPgError(editor.query(`DELETE FROM public.menu_entries WHERE version_id = $1`, [menuV1]), '42501');
    await expectPgError(addMenu(editor, menuV2, 1, 'lunch', 1, 'SNEAKED IN'), '42501');
    await expectPgError(
      owner.query(`UPDATE public.menu_entries SET name = 'X' WHERE version_id = $1`, [menuV2]),
      '42501',
    );
  });

  it('P6 only drafts can be discarded; discarding cascades its entries', async () => {
    await expectPgError(editor.query('SELECT public.discard_draft($1)', [menuV2]), 'P0001');
    await expectPgError(owner.query('DELETE FROM public.content_versions WHERE id = $1', [menuV1]), '42501');
    const d = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    expect(
      (await su.query('SELECT count(*)::int n FROM public.menu_entries WHERE version_id = $1', [d])).rows[0].n,
    ).toBe(2);
    await editor.query('SELECT public.discard_draft($1)', [d]);
    expect(
      (await su.query('SELECT count(*)::int n FROM public.menu_entries WHERE version_id = $1', [d])).rows[0].n,
    ).toBe(0);
  });

  it('P7 only one open draft per section', async () => {
    const d = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    await expectPgError(editor.query(`SELECT public.create_draft('menu')`), '23505');
    await editor.query('SELECT public.discard_draft($1)', [d]);
  });

  it('P10 two sessions publish the same draft concurrently: one succeeds, one is refused', async () => {
    const d = (await editor.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
    const s2 = await db.api(A);
    const pid2 = await backendPid(s2);
    await editor.query('BEGIN');
    await editor.query('SELECT public.publish_version($1)', [d]);
    await s2.query('BEGIN');
    const p2 = s2.query('SELECT public.publish_version($1)', [d]).then(
      () => null,
      (e) => e,
    );
    expect(await waitUntilBlocked(su, pid2)).toBe(true);
    await editor.query('COMMIT');
    expect((await p2)?.code).toBe('P0001');
    await s2.query('ROLLBACK');
    const { rows } = await su.query(
      `SELECT id FROM public.content_versions WHERE section = 'menu' AND status = 'published'`,
    );
    expect(rows.map((r) => r.id)).toEqual([d]);
  });

  it('P12 restore: copy an archived version into a new draft and publish it', async () => {
    const d = (await editor.query(`SELECT public.create_draft('menu', $1) AS id`, [menuV1])).rows[0].id;
    await editor.query('SELECT public.publish_version($1)', [d]);
    expect((await publicMenu()).map((r) => r.name)).toEqual(['AFRICAN TEA', 'PILAU RICE']);
  });

  it('P13 reviewers and anon cannot create drafts or publish', async () => {
    await expectPgError(reviewer.query(`SELECT public.create_draft('menu')`), '42501');
    await expectPgError(anon.query(`SELECT public.create_draft('menu')`), '42501');
  });
});

describe('V offerings and contacts verification', () => {
  let off1, off2;
  const addPlan = (c, v, price) =>
    c.query(
      `INSERT INTO public.offering_entries (version_id, code, kind, dev_label, public_name, price_ugx, price_basis,
                                          inclusions_text, show_publicly, sort_order)
     VALUES ($1, 'PLAN-BLD', 'semester_plan', 'PLAN-BLD', 'Pending name', $2, 'per_semester',
             'Breakfast, lunch and dinner', true, 1)`,
      [v, price],
    );

  it('V1 editors cannot manage offerings at all', async () => {
    await expectPgError(editor.query(`SELECT public.create_draft('offerings')`), '42501');
    off1 = (await admin.query(`SELECT public.create_draft('offerings') AS id`)).rows[0].id;
    await expectPgError(addPlan(editor, off1, 1300000), '42501');
  });

  it('V2 a draft cannot be published without verification', async () => {
    await addPlan(admin, off1, 1300000);
    await expectPgError(admin.query('SELECT public.publish_version($1)', [off1]), 'P0001');
  });

  it('V3 verified versions are read-only; reopening clears verification', async () => {
    await admin.query('SELECT public.verify_version($1)', [off1]);
    const v = await versionRow(off1);
    expect([v.status, v.verified_by]).toEqual(['verified', A]);
    await expectPgError(
      admin.query(`UPDATE public.offering_entries SET price_ugx = 1 WHERE version_id = $1`, [off1]),
      '42501',
    );
    await admin.query('SELECT public.reopen_version($1)', [off1]);
    const r = await versionRow(off1);
    expect([r.status, r.verified_by, r.verified_at]).toEqual(['draft', null, null]);
    await admin.query('SELECT public.verify_version($1)', [off1]);
    await admin.query('SELECT public.publish_version($1)', [off1]);
    const { rows } = await anon.query('SELECT price_ugx FROM public.offering_entries');
    expect(rows).toEqual([{ price_ugx: 1300000 }]);
  });

  it('V4 a price change needs re-verification before it can reach the public', async () => {
    off2 = (await admin.query(`SELECT public.create_draft('offerings') AS id`)).rows[0].id;
    await admin.query(`UPDATE public.offering_entries SET price_ugx = 1400000 WHERE version_id = $1`, [off2]);
    await expectPgError(admin.query('SELECT public.publish_version($1)', [off2]), 'P0001');
    expect((await anon.query('SELECT price_ugx FROM public.offering_entries')).rows).toEqual([{ price_ugx: 1300000 }]);
  });

  it('V5 same-transaction bypass attempts fail', async () => {
    await admin.query('BEGIN');
    await admin.query(`UPDATE public.offering_entries SET price_ugx = 1500000 WHERE version_id = $1`, [off2]);
    await expectPgError(
      admin.query(`UPDATE public.content_versions SET status = 'verified' WHERE id = $1`, [off2]),
      '42501',
    );
    await admin.query('ROLLBACK');
    // Owner cannot mark verified without a verifier (CHECK), nor skip straight to published (transition).
    await expectPgError(
      owner.query(`UPDATE public.content_versions SET status = 'verified' WHERE id = $1`, [off2]),
      '23514',
    );
    await expectPgError(
      owner.query(
        `UPDATE public.content_versions SET status = 'published', published_by = $2, published_at = now() WHERE id = $1`,
        [off2, A],
      ),
      '42501',
    );
    // Editors cannot verify.
    await expectPgError(editor.query('SELECT public.verify_version($1)', [off2]), '42501');
  });

  it('V6 anon sees only public columns of public entries of the published version', async () => {
    await expectPgError(anon.query('SELECT dev_label FROM public.offering_entries'), '42501');
    const c1 = (await admin.query(`SELECT public.create_draft('contacts') AS id`)).rows[0].id;
    await admin.query(
      `INSERT INTO public.contact_entries (version_id, kind, label, value, account_name, bank_name, show_publicly, sort_order)
       VALUES ($1, 'bank_account', 'Test bank', '0000000000', 'Test Account Ltd', 'Test Bank', false, 1),
              ($1, 'phone', 'Enquiries', '0700 000 000', NULL, NULL, true, 2)`,
      [c1],
    );
    await admin.query('SELECT public.verify_version($1)', [c1]);
    await admin.query('SELECT public.publish_version($1)', [c1]);
    const { rows } = await anon.query('SELECT kind, value FROM public.contact_entries ORDER BY sort_order');
    expect(rows).toEqual([{ kind: 'phone', value: '0700 000 000' }]);
  });
});
