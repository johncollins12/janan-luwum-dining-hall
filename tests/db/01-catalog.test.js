// Acceptance item 1 and 2: migrations applied to a clean database; grants, RLS,
// policies, triggers and function EXECUTE rights match the approved design exactly.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestDb } from './helpers.js';

let db, su;
beforeAll(async () => {
  db = await createTestDb('catalog');
  su = await db.superuser();
});
afterAll(async () => {
  await db.close();
});

const TABLES = [
  'staff_profiles',
  'staff_invariants',
  'meal_periods',
  'content_versions',
  'menu_entries',
  'menu_meal_photos',
  'gallery_photos',
  'product_entries',
  'offering_entries',
  'contact_entries',
  'announcements',
  'feedback_submissions',
  'feedback_rate_limits',
  'audit_log',
];
const ROLES = `('anon','authenticated','feedback_writer','service_role','authenticator')`;

describe('C0 migrations', () => {
  it('C0.01 all fourteen tables exist, owned by the migration role', async () => {
    const { rows } = await su.query(
      `SELECT relname, relowner::regrole::text AS owner FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname`,
    );
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    expect(new Set(rows.map((r) => r.owner))).toEqual(new Set(['app_owner']));
  });

  it('C0.02 seed contains only meal periods and the invariant row', async () => {
    const { rows } = await su.query(`
      SELECT (SELECT count(*)::int FROM public.meal_periods) mp,
             (SELECT count(*)::int FROM public.staff_invariants) si,
             (SELECT count(*)::int FROM public.content_versions) cv,
             (SELECT count(*)::int FROM public.offering_entries) oe,
             (SELECT count(*)::int FROM public.contact_entries) ce,
             (SELECT active_admins FROM public.staff_invariants) admins,
             (SELECT bootstrapped FROM public.staff_invariants) boot`);
    expect(rows[0]).toEqual({ mp: 3, si: 1, cv: 0, oe: 0, ce: 0, admins: 0, boot: false });
  });
});

describe('C1 row-level security', () => {
  it('C1.01 RLS enabled on every table and forced on none (A-7 deferred)', async () => {
    const { rows } = await su.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'`,
    );
    for (const r of rows) {
      expect(r.relrowsecurity, r.relname).toBe(true);
      expect(r.relforcerowsecurity, r.relname).toBe(false);
    }
  });

  it('C1.02 policy set matches the design exactly', async () => {
    const { rows } = await su.query(
      `SELECT tablename || '.' || policyname || ':' || cmd || ':' || array_to_string(roles, ',') AS p
       FROM pg_policies WHERE schemaname = 'public' ORDER BY 1`,
    );
    expect(rows.map((r) => r.p)).toEqual([
      'announcements.an_public_read:SELECT:anon',
      'announcements.an_staff_delete:DELETE:authenticated',
      'announcements.an_staff_insert:INSERT:authenticated',
      'announcements.an_staff_read:SELECT:authenticated',
      'announcements.an_staff_update:UPDATE:authenticated',
      'audit_log.audit_admin_read:SELECT:authenticated',
      'contact_entries.ce_admin_delete:DELETE:authenticated',
      'contact_entries.ce_admin_insert:INSERT:authenticated',
      'contact_entries.ce_admin_update:UPDATE:authenticated',
      'contact_entries.ce_public_read:SELECT:anon',
      'contact_entries.ce_staff_read:SELECT:authenticated',
      'content_versions.cv_public_read:SELECT:anon',
      'content_versions.cv_staff_read:SELECT:authenticated',
      'feedback_submissions.fb_admin_delete:DELETE:authenticated',
      'feedback_submissions.fb_staff_read:SELECT:authenticated',
      'feedback_submissions.fb_staff_update:UPDATE:authenticated',
      'gallery_photos.gp_admin_delete:DELETE:authenticated',
      'gallery_photos.gp_admin_insert:INSERT:authenticated',
      'gallery_photos.gp_admin_update:UPDATE:authenticated',
      'gallery_photos.gp_public_read:SELECT:anon',
      'gallery_photos.gp_staff_read:SELECT:authenticated',
      'meal_periods.meal_periods_read:SELECT:anon,authenticated',
      'menu_entries.me_public_read:SELECT:anon',
      'menu_entries.me_staff_delete:DELETE:authenticated',
      'menu_entries.me_staff_insert:INSERT:authenticated',
      'menu_entries.me_staff_read:SELECT:authenticated',
      'menu_entries.me_staff_update:UPDATE:authenticated',
      'menu_meal_photos.mmp_admin_delete:DELETE:authenticated',
      'menu_meal_photos.mmp_admin_insert:INSERT:authenticated',
      'menu_meal_photos.mmp_admin_update:UPDATE:authenticated',
      'menu_meal_photos.mmp_public_read:SELECT:anon',
      'menu_meal_photos.mmp_staff_read:SELECT:authenticated',
      'offering_entries.oe_admin_delete:DELETE:authenticated',
      'offering_entries.oe_admin_insert:INSERT:authenticated',
      'offering_entries.oe_admin_update:UPDATE:authenticated',
      'offering_entries.oe_public_read:SELECT:anon',
      'offering_entries.oe_staff_read:SELECT:authenticated',
      'product_entries.pe_admin_delete:DELETE:authenticated',
      'product_entries.pe_admin_insert:INSERT:authenticated',
      'product_entries.pe_admin_update:UPDATE:authenticated',
      'product_entries.pe_public_read:SELECT:anon',
      'product_entries.pe_staff_read:SELECT:authenticated',
      'staff_profiles.staff_select:SELECT:authenticated',
      'staff_profiles.staff_update_name_admin:UPDATE:authenticated',
      'staff_profiles.staff_update_own_name:UPDATE:authenticated',
    ]);
  });
});

describe('C1S storage', () => {
  it('C1.03 the only app policy on storage.objects is the Administrator upload rule', async () => {
    const { rows } = await su.query(
      `SELECT tablename || '.' || policyname || ':' || cmd || ':' || array_to_string(roles, ',') AS p
       FROM pg_policies WHERE schemaname = 'storage' ORDER BY 1`,
    );
    expect(rows.map((r) => r.p)).toEqual(['objects.menu_photos_admin_upload:INSERT:authenticated']);
  });
});

describe('C2 privileges', () => {
  it('C2.01 table-level privileges match the design exactly', async () => {
    const { rows } = await su.query(`
      SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END
             || ':' || c.relname || ':' || a.privilege_type AS g
      FROM pg_class c, aclexplode(c.relacl) a
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'S')
        AND (a.grantee = 0 OR a.grantee::regrole::text IN ${ROLES})
      ORDER BY 1`);
    expect(rows.map((r) => r.g)).toEqual([
      'anon:meal_periods:SELECT',
      'authenticated:announcements:DELETE',
      'authenticated:announcements:SELECT',
      'authenticated:audit_log:SELECT',
      'authenticated:contact_entries:DELETE',
      'authenticated:contact_entries:SELECT',
      'authenticated:content_versions:SELECT',
      'authenticated:feedback_submissions:DELETE',
      'authenticated:feedback_submissions:SELECT',
      'authenticated:gallery_photos:DELETE',
      'authenticated:gallery_photos:SELECT',
      'authenticated:meal_periods:SELECT',
      'authenticated:menu_entries:DELETE',
      'authenticated:menu_entries:SELECT',
      'authenticated:menu_meal_photos:DELETE',
      'authenticated:menu_meal_photos:SELECT',
      'authenticated:offering_entries:DELETE',
      'authenticated:offering_entries:SELECT',
      'authenticated:product_entries:DELETE',
      'authenticated:product_entries:SELECT',
    ]);
  });

  it('C2.02 column-level privileges match the design exactly', async () => {
    const { rows } = await su.query(`
      SELECT a.grantee::regrole::text || ':' || c.relname || ':' || x.privilege_type AS k,
             string_agg(a2.attname, ',' ORDER BY a2.attname) AS cols
      FROM pg_class c
      JOIN pg_attribute a2 ON a2.attrelid = c.oid AND a2.attnum > 0 AND NOT a2.attisdropped
      CROSS JOIN LATERAL aclexplode(a2.attacl) x
      CROSS JOIN LATERAL (SELECT x.grantee) a
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND (x.grantee = 0 OR x.grantee::regrole::text IN ${ROLES})
      GROUP BY 1 ORDER BY 1`);
    const got = Object.fromEntries(rows.map((r) => [r.k, r.cols]));
    expect(got).toEqual({
      'anon:announcements:SELECT': 'body,ends_at,id,starts_at,status,title',
      'anon:contact_entries:SELECT':
        'account_name,bank_name,id,kind,label,meal_period,show_publicly,sort_order,value,version_id',
      'anon:content_versions:SELECT': 'id,published_at,section,status',
      'anon:gallery_photos:SELECT':
        'alt_text,caption,height,id,image_path,published_at,sort_order,status,thumb_path,width',
      'anon:menu_entries:SELECT': 'day_of_week,id,meal_period,name,note,position,source_label,version_id',
      'anon:menu_meal_photos:SELECT':
        'alt_text,day_of_week,height,id,image_path,meal_period,thumb_path,version_id,width',
      'anon:product_entries:SELECT':
        'category,height,id,image_path,name,price_ugx,sort_order,thumb_path,version_id,width',
      'anon:offering_entries:SELECT':
        'code,id,inclusions_text,kind,price_basis,price_ugx,public_name,show_publicly,sort_order,version_id',
      'authenticated:announcements:INSERT': 'body,ends_at,starts_at,title',
      'authenticated:announcements:UPDATE': 'body,ends_at,starts_at,title',
      'authenticated:contact_entries:INSERT':
        'account_name,bank_name,kind,label,meal_period,show_publicly,sort_order,value,version_id',
      'authenticated:contact_entries:UPDATE':
        'account_name,bank_name,kind,label,meal_period,show_publicly,sort_order,value',
      'authenticated:feedback_submissions:UPDATE': 'internal_note,status',
      'authenticated:gallery_photos:INSERT': 'alt_text,caption,height,image_path,sort_order,thumb_path,width',
      'authenticated:gallery_photos:UPDATE': 'alt_text,caption,sort_order',
      'authenticated:menu_entries:INSERT': 'day_of_week,meal_period,name,note,position,source_label,version_id',
      'authenticated:menu_entries:UPDATE': 'day_of_week,meal_period,name,note,position,source_label',
      'authenticated:menu_meal_photos:INSERT':
        'alt_text,day_of_week,height,image_path,meal_period,thumb_path,version_id,width',
      'authenticated:menu_meal_photos:UPDATE': 'alt_text',
      'authenticated:product_entries:INSERT':
        'category,height,image_path,name,price_ugx,sort_order,thumb_path,version_id,width',
      'authenticated:product_entries:UPDATE': 'category,height,image_path,name,price_ugx,sort_order,thumb_path,width',
      'authenticated:offering_entries:INSERT':
        'code,dev_label,inclusions_text,kind,price_basis,price_ugx,public_name,show_publicly,sort_order,version_id',
      'authenticated:offering_entries:UPDATE':
        'code,dev_label,inclusions_text,kind,price_basis,price_ugx,public_name,show_publicly,sort_order',
      'authenticated:staff_profiles:SELECT': 'created_at,deactivated_at,full_name,id,role,status,updated_at',
      'authenticated:staff_profiles:UPDATE': 'full_name',
    });
  });

  it('C2.03 function EXECUTE rights match the design; none for PUBLIC or anon', async () => {
    const { rows } = await su.query(`
      SELECT p.proname, p.proacl IS NULL AS default_acl,
             coalesce((SELECT string_agg(CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, ','
                                         ORDER BY 1)
                       FROM aclexplode(p.proacl) x
                       WHERE x.privilege_type = 'EXECUTE'
                         AND (x.grantee = 0 OR x.grantee::regrole::text IN ${ROLES})), '') AS execs
      FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace ORDER BY 1`);
    const forAuth = [
      'activate_staff',
      'archive_gallery_photo',
      'is_active_administrator',
      'publish_gallery_photo',
      'archive_announcement',
      'create_draft',
      'current_staff_role',
      'deactivate_staff',
      'discard_draft',
      'publish_announcement',
      'publish_version',
      'reopen_version',
      'set_staff_role',
      'verify_version',
    ];
    for (const r of rows) {
      expect(r.default_acl, `${r.proname} must not rely on default PUBLIC execute`).toBe(false);
      const expected = forAuth.includes(r.proname)
        ? 'authenticated'
        : r.proname === 'submit_feedback'
          ? 'feedback_writer'
          : '';
      expect(r.execs, r.proname).toBe(expected);
    }
  });

  it('C2.04 every SECURITY DEFINER function pins an empty search_path', async () => {
    const { rows } = await su.query(`
      SELECT proname, prosecdef, proconfig FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace`);
    for (const r of rows) {
      expect(r.proconfig, r.proname).toContain('search_path=""');
    }
  });

  it('C2.05 feedback_writer is least-privilege: EXECUTE on submit_feedback only, no table privileges', async () => {
    const { rows: priv } = await su.query(`
      SELECT count(*)::int n FROM information_schema.role_table_grants WHERE grantee = 'feedback_writer'
      UNION ALL SELECT count(*)::int FROM information_schema.column_privileges WHERE grantee = 'feedback_writer'`);
    expect(priv.map((r) => r.n)).toEqual([0, 0]);
    const { rows } = await su.query(`
      SELECT rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolcanlogin, rolconnlimit,
             (SELECT array_agg(c) FROM pg_db_role_setting s, unnest(s.setconfig) c
              WHERE s.setrole = r.oid) AS settings,
             (SELECT count(*)::int FROM pg_auth_members m WHERE m.member = r.oid) AS memberships
      FROM pg_roles r WHERE rolname = 'feedback_writer'`);
    expect(rows[0]).toMatchObject({
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolbypassrls: false,
      rolcanlogin: true,
      rolconnlimit: 5,
      memberships: 0,
    });
    expect(rows[0].settings).toContain('statement_timeout=5s');
  });

  it('C2.06 future tables created by the owner get no client privileges (defaults revoked)', async () => {
    const owner = await db.owner();
    await owner.query('CREATE TABLE public.zz_probe (id int)');
    const { rows } = await su.query(`
      SELECT has_table_privilege('anon', 'public.zz_probe', 'SELECT') a,
             has_table_privilege('authenticated', 'public.zz_probe', 'INSERT') b,
             has_table_privilege('service_role', 'public.zz_probe', 'SELECT') c`);
    await owner.query('DROP TABLE public.zz_probe');
    expect(rows[0]).toEqual({ a: false, b: false, c: false });
  });
});

describe('C3 triggers', () => {
  it('C3.01 trigger set matches the design exactly', async () => {
    const { rows } = await su.query(`
      SELECT c.relnamespace::regnamespace::text || '.' || c.relname || '.' || t.tgname AS t
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE NOT t.tgisinternal AND c.relnamespace IN ('public'::regnamespace, 'auth'::regnamespace)
      ORDER BY 1`);
    expect(rows.map((r) => r.t)).toEqual([
      'auth.users.a10_create_staff_profile',
      'public.announcements.a90_audit',
      'public.announcements.b10_meta',
      'public.announcements.b11_created',
      'public.audit_log.b10_append_only',
      'public.audit_log.b11_no_truncate',
      'public.contact_entries.a90_audit',
      'public.contact_entries.b10_meta',
      'public.contact_entries.b20_draft_only',
      'public.content_versions.a90_audit',
      'public.content_versions.b10_meta',
      'public.content_versions.b11_created',
      'public.content_versions.b20_transition',
      'public.feedback_submissions.a90_audit',
      'public.feedback_submissions.b10_meta',
      'public.feedback_submissions.b20_insert_guard',
      'public.feedback_submissions.b21_review_stamp',
      'public.gallery_photos.a90_audit',
      'public.gallery_photos.b10_meta',
      'public.gallery_photos.b11_created',
      'public.meal_periods.b10_meta',
      'public.menu_entries.b10_meta',
      'public.menu_entries.b20_draft_only',
      'public.menu_meal_photos.a90_audit',
      'public.menu_meal_photos.b10_meta',
      'public.menu_meal_photos.b20_draft_only',
      'public.offering_entries.a90_audit',
      'public.offering_entries.b10_meta',
      'public.offering_entries.b20_draft_only',
      'public.product_entries.a90_audit',
      'public.product_entries.b10_meta',
      'public.product_entries.b20_draft_only',
      'public.staff_invariants.b10_meta',
      'public.staff_invariants.b20_guard',
      'public.staff_profiles.a20_admin_counter',
      'public.staff_profiles.a90_audit',
      'public.staff_profiles.b10_meta',
      'public.staff_profiles.b11_created',
      'public.staff_profiles.b25_privileged_fields',
      'public.staff_profiles.b26_transition',
      'public.staff_profiles.b30_no_delete',
    ]);
  });
});
