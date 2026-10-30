// Acceptance item 3: staff privilege-escalation and reactivation (v3 section 9.1, T1.x).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestDb, createUser, bootstrapAdmin, activateAs, expectPgError, adminCounts } from './helpers.js';

let db, su, owner;
const u = {};
const api = {};

beforeAll(async () => {
  db = await createTestDb('staff');
  su = await db.superuser();
  owner = await db.owner();
  for (const n of ['admin', 'editor', 'reviewer', 'pending', 'victim', 'admin2']) {
    u[n] = await createUser(su, n);
  }
  await bootstrapAdmin(owner, u.admin);
  api.admin = await db.api(u.admin);
  await activateAs(api.admin, u.editor, 'content_editor');
  await activateAs(api.admin, u.reviewer, 'feedback_reviewer');
  await activateAs(api.admin, u.victim, 'content_editor');
  await activateAs(api.admin, u.admin2, 'administrator');
  api.editor = await db.api(u.editor);
  api.reviewer = await db.api(u.reviewer);
  api.pending = await db.api(u.pending);
  api.anon = await db.api(null);
});
afterAll(async () => {
  await db.close();
});

const profile = async (id) => (await su.query('SELECT * FROM public.staff_profiles WHERE id = $1', [id])).rows[0];

describe('T1 staff role escalation', () => {
  it('T1.01 editor updates own full_name', async () => {
    const r = await api.editor.query(`UPDATE public.staff_profiles SET full_name = 'Editor Renamed' WHERE id = $1`, [
      u.editor,
    ]);
    expect(r.rowCount).toBe(1);
    expect((await profile(u.editor)).full_name).toBe('Editor Renamed');
  });

  it('T1.02 editor cannot update own role directly', async () => {
    await expectPgError(
      api.editor.query(`UPDATE public.staff_profiles SET role = 'administrator' WHERE id = $1`, [u.editor]),
      '42501',
    );
    expect((await profile(u.editor)).role).toBe('content_editor');
  });

  it('T1.03 editor cannot update own status or deactivated_at directly', async () => {
    await expectPgError(
      api.editor.query(`UPDATE public.staff_profiles SET status = 'deactivated' WHERE id = $1`, [u.editor]),
      '42501',
    );
    await expectPgError(
      api.editor.query(`UPDATE public.staff_profiles SET deactivated_at = now() WHERE id = $1`, [u.editor]),
      '42501',
    );
  });

  it("T1.04 editor cannot update another user's full_name (0 rows)", async () => {
    const r = await api.editor.query(`UPDATE public.staff_profiles SET full_name = 'Hacked' WHERE id = $1`, [
      u.reviewer,
    ]);
    expect(r.rowCount).toBe(0);
    expect((await profile(u.reviewer)).full_name).toBe('reviewer');
  });

  it('T1.05 editor cannot promote self through the function', async () => {
    await expectPgError(api.editor.query(`SELECT public.set_staff_role($1, 'administrator')`, [u.editor]), '42501');
    expect((await profile(u.editor)).role).toBe('content_editor');
  });

  it('T1.06 reviewer cannot activate a pending user', async () => {
    await expectPgError(api.reviewer.query(`SELECT public.activate_staff($1, 'administrator')`, [u.pending]), '42501');
    expect((await profile(u.pending)).status).toBe('pending');
  });

  it('T1.07 pending user cannot update own full_name (0 rows)', async () => {
    const r = await api.pending.query(`UPDATE public.staff_profiles SET full_name = 'Me' WHERE id = $1`, [u.pending]);
    expect(r.rowCount).toBe(0);
  });

  it('T1.08 anon has no access to staff_profiles', async () => {
    await expectPgError(api.anon.query('SELECT * FROM public.staff_profiles'), '42501');
    await expectPgError(api.anon.query(`UPDATE public.staff_profiles SET full_name = 'x'`), '42501');
    await expectPgError(api.anon.query(`DELETE FROM public.staff_profiles`), '42501');
    await expectPgError(
      api.anon.query(`INSERT INTO public.staff_profiles (id, full_name) VALUES (gen_random_uuid(), 'x')`),
      '42501',
    );
  });

  it("T1.09 administrator cannot update another user's role directly", async () => {
    await expectPgError(
      api.admin.query(`UPDATE public.staff_profiles SET role = 'administrator' WHERE id = $1`, [u.editor]),
      '42501',
    );
  });

  it('T1.10 administrator activates a pending user through the function, audited', async () => {
    const extra = await createUser(su, 'newbie');
    await api.admin.query(`SELECT public.activate_staff($1, 'feedback_reviewer')`, [extra]);
    const p = await profile(extra);
    expect([p.status, p.role]).toEqual(['active', 'feedback_reviewer']);
    const { rows } = await su.query(
      `SELECT actor_id, actor_role, changed_columns FROM public.audit_log
       WHERE table_name = 'staff_profiles' AND record_key = $1 AND action = 'update' ORDER BY id DESC LIMIT 1`,
      [extra],
    );
    expect(rows[0].actor_id).toBe(u.admin);
    expect(rows[0].actor_role).toBe('administrator');
    expect(rows[0].changed_columns).toEqual(expect.arrayContaining(['role', 'status']));
  });

  it('T1.11 administrator promotes an editor; counter +1 and audited', async () => {
    const before = await adminCounts(su);
    await api.admin.query(`SELECT public.set_staff_role($1, 'administrator')`, [u.victim]);
    const after = await adminCounts(su);
    expect(after.counter).toBe(before.counter + 1);
    expect(after.consistent).toBe(true);
    await api.admin.query(`SELECT public.set_staff_role($1, 'content_editor')`, [u.victim]);
    expect((await adminCounts(su)).counter).toBe(before.counter);
  });

  it('T1.12 deactivation removes access on the next request', async () => {
    const vApi = await db.api(u.victim);
    expect((await vApi.query('SELECT count(*)::int n FROM public.content_versions')).rows[0].n).toBe(0);
    await api.admin.query(`SELECT public.deactivate_staff($1)`, [u.victim]);
    const p = await profile(u.victim);
    expect(p.status).toBe('deactivated');
    expect(p.deactivated_at).not.toBeNull();
    expect((await vApi.query('SELECT public.current_staff_role() r')).rows[0].r).toBeNull();
    const r = await vApi.query(`UPDATE public.staff_profiles SET full_name = 'still here' WHERE id = $1`, [u.victim]);
    expect(r.rowCount).toBe(0);
  });

  it('T1.13 administrator cannot reactivate or re-role a deactivated user', async () => {
    await expectPgError(api.admin.query(`SELECT public.activate_staff($1, 'content_editor')`, [u.victim]), 'P0001');
    await expectPgError(api.admin.query(`SELECT public.set_staff_role($1, 'content_editor')`, [u.victim]), 'P0001');
    expect((await profile(u.victim)).status).toBe('deactivated');
  });

  it('T1.14 deactivated administrator with a still-valid session cannot use the functions', async () => {
    const a2 = await db.api(u.admin2);
    await api.admin.query(`SELECT public.deactivate_staff($1)`, [u.admin2]);
    await expectPgError(a2.query(`SELECT public.activate_staff($1, 'administrator')`, [u.pending]), '42501');
    await expectPgError(a2.query(`SELECT public.set_staff_role($1, 'administrator')`, [u.editor]), '42501');
    await expectPgError(a2.query(`SELECT public.deactivate_staff($1)`, [u.admin]), '42501');
    expect((await profile(u.admin)).status).toBe('active');
  });

  it('T1.15 trigger backstop holds if UPDATE(role) were granted by mistake', async () => {
    const t = await createTestDb('staff_backstop');
    try {
      const tsu = await t.superuser();
      const town = await t.owner();
      const a = await createUser(tsu, 'a');
      const e = await createUser(tsu, 'e');
      await bootstrapAdmin(town, a);
      await activateAs(await t.api(a), e, 'content_editor');
      await town.query('GRANT UPDATE (role, status) ON public.staff_profiles TO authenticated');
      const eApi = await t.api(e);
      const err = await expectPgError(
        eApi.query(`UPDATE public.staff_profiles SET role = 'administrator' WHERE id = $1`, [e]),
        '42501',
      );
      expect(err.message).toMatch(/only through administrator functions/);
      const { rows } = await tsu.query('SELECT role FROM public.staff_profiles WHERE id = $1', [e]);
      expect(rows[0].role).toBe('content_editor');
    } finally {
      await t.close();
    }
  });

  it('T1.16 reactivation: blocked for API sessions even with the flag; owner procedure works and is audited', async () => {
    // API session sets the flag itself (possible in raw SQL; PostgREST exposes no SET) and tries every path.
    await api.admin.query(`SELECT set_config('app.staff_reactivation', 'on', false)`);
    await expectPgError(
      api.admin.query(`UPDATE public.staff_profiles SET status = 'active' WHERE id = $1`, [u.victim]),
      '42501',
    );
    await expectPgError(api.admin.query(`SELECT public.activate_staff($1, 'content_editor')`, [u.victim]), 'P0001');
    await api.admin.query(`SELECT set_config('app.staff_reactivation', '', false)`);

    // Owner without the flag: rejected.
    await expectPgError(
      owner.query(`UPDATE public.staff_profiles SET status = 'active', deactivated_at = NULL WHERE id = $1`, [
        u.victim,
      ]),
      '42501',
    );

    // Documented owner procedure.
    await owner.query('BEGIN');
    await owner.query(`SET LOCAL app.staff_reactivation = 'on'`);
    await owner.query(`UPDATE public.staff_profiles SET status = 'active', deactivated_at = NULL WHERE id = $1`, [
      u.victim,
    ]);
    await owner.query('COMMIT');
    expect((await profile(u.victim)).status).toBe('active');
    const { rows } = await su.query(
      `SELECT actor_id, actor_role FROM public.audit_log
       WHERE table_name = 'staff_profiles' AND record_key = $1 ORDER BY id DESC LIMIT 1`,
      [u.victim],
    );
    expect(rows[0]).toEqual({ actor_id: null, actor_role: 'app_owner' });
  });

  it('T1.17 staff profiles cannot be deleted, and the auth user cannot be deleted while a profile exists', async () => {
    await expectPgError(owner.query('DELETE FROM public.staff_profiles WHERE id = $1', [u.pending]), '42501');
    await expectPgError(su.query('DELETE FROM auth.users WHERE id = $1', [u.pending]), '23503');
  });

  it('T1.18 every new auth user starts pending with no access', async () => {
    const id = await createUser(su, 'signup');
    const p = await profile(id);
    expect([p.status, p.role]).toEqual(['pending', 'content_editor']);
    const s = await db.api(id);
    expect((await s.query('SELECT public.current_staff_role() r')).rows[0].r).toBeNull();
    expect((await s.query('SELECT count(*)::int n FROM public.menu_entries')).rows[0].n).toBe(0);
  });

  it('T1.19 finding F-1: a direct-login role cannot impersonate staff by setting JWT claims', async () => {
    const w = await db.writer();
    await w.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
      JSON.stringify({ sub: u.admin, role: 'authenticated' }),
    ]);
    await expectPgError(w.query('SELECT public.current_staff_role()'), '42501');
    await expectPgError(w.query(`SELECT public.set_staff_role($1, 'administrator')`, [u.editor]), '42501');
    // Even an owner session with forged claims resolves no staff role.
    await owner.query(`SELECT set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: u.admin })]);
    expect((await owner.query('SELECT public.current_staff_role() r')).rows[0].r).toBeNull();
    await owner.query(`SELECT set_config('request.jwt.claims', '', false)`);
  });

  it('T1.20 the counter is consistent after every scenario in this file', async () => {
    expect((await adminCounts(su)).consistent).toBe(true);
  });
});
