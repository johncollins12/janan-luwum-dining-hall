// A-7 experiment (FORCE RLS deferred). Records what actually happens in this
// environment when FORCE is turned on, so the Architect can decide with evidence.
// These tests assert the observed behaviour; they do not approve FORCE.
import { describe, it, expect } from 'vitest';
import { createTestDb, createUser, bootstrapAdmin, expectPgError } from './helpers.js';

describe('X7 FORCE ROW LEVEL SECURITY experiment', () => {
  it('X7.01 FORCE on staff_profiles makes current_staff_role() resolve to NULL, locking every administrator out', async () => {
    const db = await createTestDb('x701');
    try {
      const su = await db.superuser();
      const owner = await db.owner();
      const a = await createUser(su, 'admin');
      const p = await createUser(su, 'pending');
      await bootstrapAdmin(owner, a);
      const admin = await db.api(a);
      expect((await admin.query('SELECT public.current_staff_role() r')).rows[0].r).toBe('administrator');
      await owner.query('ALTER TABLE public.staff_profiles FORCE ROW LEVEL SECURITY');
      expect((await admin.query('SELECT public.current_staff_role() r')).rows[0].r).toBeNull();
      await expectPgError(admin.query(`SELECT public.activate_staff($1, 'content_editor')`, [p]), '42501');
    } finally {
      await db.close();
    }
  });

  it('X7.02 FORCE on content_versions makes publish_version unable to see any version', async () => {
    const db = await createTestDb('x702');
    try {
      const su = await db.superuser();
      const owner = await db.owner();
      const a = await createUser(su, 'admin');
      await bootstrapAdmin(owner, a);
      const admin = await db.api(a);
      const v = (await admin.query(`SELECT public.create_draft('menu') AS id`)).rows[0].id;
      await admin.query(
        `INSERT INTO public.menu_entries (version_id, day_of_week, meal_period, position, name)
                         VALUES ($1, 0, 'lunch', 1, 'BEANS STEW')`,
        [v],
      );
      await owner.query('ALTER TABLE public.content_versions FORCE ROW LEVEL SECURITY');
      await expectPgError(admin.query('SELECT public.publish_version($1)', [v]), 'P0002');
    } finally {
      await db.close();
    }
  });
});
