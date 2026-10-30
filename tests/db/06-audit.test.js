// Acceptance item 6: audit trail records privileged staff changes and feedback review
// actions, without copying sensitive feedback content.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestDb, createUser, bootstrapAdmin, activateAs, expectPgError, clientKey } from './helpers.js';

let db, su, owner, A, R, E, X, admin, reviewer, editor;
const MESSAGE = 'Secret complaint text that must never be copied 12345';
const NAME = 'Visitor Private Name';
const CONTACT = 'private.visitor@example.test';
const NOTE = 'Internal note text that must never be copied 67890';

beforeAll(async () => {
  db = await createTestDb('audit');
  su = await db.superuser();
  owner = await db.owner();
  [A, R, E, X] = [
    await createUser(su, 'admin'),
    await createUser(su, 'reviewer'),
    await createUser(su, 'editor'),
    await createUser(su, 'extra'),
  ];
  await bootstrapAdmin(owner, A);
  admin = await db.api(A);
  await activateAs(admin, R, 'feedback_reviewer');
  await activateAs(admin, E, 'content_editor');
  reviewer = await db.api(R);
  editor = await db.api(E);
});
afterAll(async () => {
  await db.close();
});

const auditFor = async (table, key) =>
  (
    await su.query(
      `SELECT action, actor_id, actor_role, changed_columns, old_values, new_values
   FROM public.audit_log WHERE table_name = $1 AND record_key = $2 ORDER BY id`,
      [table, key],
    )
  ).rows;

describe('A audit trail', () => {
  it('A1 activation, role change and deactivation each produce an attributed audit row', async () => {
    await admin.query(`SELECT public.activate_staff($1, 'feedback_reviewer')`, [X]);
    await admin.query(`SELECT public.set_staff_role($1, 'administrator')`, [X]);
    await admin.query(`SELECT public.set_staff_role($1, 'content_editor')`, [X]);
    await admin.query(`SELECT public.deactivate_staff($1)`, [X]);
    const rows = (await auditFor('staff_profiles', X)).filter((r) => r.action === 'update');
    expect(rows.map((r) => [r.actor_id, r.actor_role])).toEqual(Array(4).fill([A, 'administrator']));
    expect(rows[0].changed_columns).toEqual(expect.arrayContaining(['role', 'status']));
    expect(rows[1].new_values.role).toBe('administrator');
    expect(rows[2].old_values.role).toBe('administrator');
    expect(rows[3].changed_columns).toEqual(expect.arrayContaining(['deactivated_at', 'status']));
    // The insert row came from the auth trigger, not from a staff member.
    const ins = (await auditFor('staff_profiles', X)).find((r) => r.action === 'insert');
    expect(ins.actor_id).toBeNull();
  });

  it('A2 feedback review actions are audited without message, name, contact or note text', async () => {
    const w = await db.writer();
    await w.query(`SELECT public.submit_feedback($1, 'service', $2, 2::smallint, 'visitor', $3, $4, true)`, [
      clientKey('a2'),
      MESSAGE,
      NAME,
      CONTACT,
    ]);
    const {
      rows: [fb],
    } = await su.query('SELECT id FROM public.feedback_submissions');
    expect(await auditFor('feedback_submissions', fb.id)).toEqual([]); // public insert not audited
    await reviewer.query(`UPDATE public.feedback_submissions SET status = 'in_review', internal_note = $1`, [NOTE]);
    await reviewer.query(`UPDATE public.feedback_submissions SET status = 'resolved'`);
    await admin.query('DELETE FROM public.feedback_submissions');
    const rows = await auditFor('feedback_submissions', fb.id);
    expect(rows.map((r) => [r.action, r.actor_id, r.actor_role])).toEqual([
      ['update', R, 'feedback_reviewer'],
      ['update', R, 'feedback_reviewer'],
      ['delete', A, 'administrator'],
    ]);
    expect(rows[0].changed_columns).toEqual(['status', 'internal_note']);
    expect(rows[0].new_values).toEqual({ status: 'in_review', handled_by: R });
    const everything = JSON.stringify((await su.query(`SELECT * FROM public.audit_log`)).rows);
    for (const secret of [MESSAGE, NAME, CONTACT, NOTE]) expect(everything).not.toContain(secret);
  });

  it('A3 offering price changes and publication are audited with old and new values', async () => {
    const v = (await admin.query(`SELECT public.create_draft('offerings') AS id`)).rows[0].id;
    await admin.query(
      `INSERT INTO public.offering_entries (version_id, code, kind, dev_label, price_ugx, price_basis, inclusions_text, sort_order)
       VALUES ($1, 'PLAN-LD', 'semester_plan', 'PLAN-LD', 1000000, 'per_semester', 'Lunch and dinner', 1)`,
      [v],
    );
    await admin.query(`UPDATE public.offering_entries SET price_ugx = 1100000 WHERE version_id = $1`, [v]);
    const {
      rows: [entry],
    } = await su.query('SELECT id FROM public.offering_entries WHERE version_id = $1', [v]);
    const rows = await auditFor('offering_entries', entry.id);
    const upd = rows.find((r) => r.action === 'update');
    expect([upd.old_values.price_ugx, upd.new_values.price_ugx, upd.actor_id]).toEqual([1000000, 1100000, A]);
    await admin.query('SELECT public.verify_version($1)', [v]);
    await admin.query('SELECT public.publish_version($1)', [v]);
    const vrows = await auditFor('content_versions', v);
    expect(vrows.filter((r) => r.action === 'update').map((r) => r.new_values.status)).toEqual([
      'verified',
      'published',
    ]);
  });

  it('A4 audit log is append-only for every application role; TRUNCATE is blocked', async () => {
    await expectPgError(admin.query(`UPDATE public.audit_log SET actor_role = 'x'`), '42501');
    await expectPgError(admin.query(`DELETE FROM public.audit_log`), '42501');
    await expectPgError(
      admin.query(
        `INSERT INTO public.audit_log (table_name, record_key, action, actor_role) VALUES ('t','k','insert','x')`,
      ),
      '42501',
    );
    await expectPgError(owner.query(`UPDATE public.audit_log SET actor_role = 'x'`), '42501');
    await expectPgError(owner.query(`DELETE FROM public.audit_log`), '42501');
    await expectPgError(owner.query(`TRUNCATE public.audit_log`), '42501');
  });

  it('A5 only administrators can read the audit log', async () => {
    expect((await admin.query('SELECT count(*)::int n FROM public.audit_log')).rows[0].n).toBeGreaterThan(0);
    expect((await editor.query('SELECT count(*)::int n FROM public.audit_log')).rows[0].n).toBe(0);
    expect((await reviewer.query('SELECT count(*)::int n FROM public.audit_log')).rows[0].n).toBe(0);
    await expectPgError((await db.api(null)).query('SELECT * FROM public.audit_log'), '42501');
    await expectPgError((await db.writer()).query('SELECT * FROM public.audit_log'), '42501');
  });

  it('A6 limitation (expected): the database owner can still disable the guard, so the log is not tamper-proof', async () => {
    await owner.query('ALTER TABLE public.audit_log DISABLE TRIGGER b10_append_only');
    const r = await owner.query(
      `UPDATE public.audit_log SET actor_role = actor_role WHERE id = (SELECT min(id) FROM public.audit_log)`,
    );
    expect(r.rowCount).toBe(1);
    await owner.query('ALTER TABLE public.audit_log ENABLE TRIGGER b10_append_only');
  });
});
