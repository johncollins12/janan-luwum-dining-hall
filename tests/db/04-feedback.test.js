// Acceptance item 5: feedback write path (v3 section 9.2, T2.x).
import { describe, it, expect } from 'vitest';
import pg from 'pg';
import {
  createTestDb,
  createUser,
  bootstrapAdmin,
  activateAs,
  expectPgError,
  clientKey,
  sleep,
  backendPid,
} from './helpers.js';

const submit = (c, key, msg = 'The rice was cold today, please check.') =>
  c.query(`SELECT public.submit_feedback($1, 'food', $2, 4::smallint, 'resident_student', NULL, NULL, false)`, [
    key,
    msg,
  ]);

async function fresh(tag) {
  const db = await createTestDb(tag);
  const su = await db.superuser();
  return { db, su };
}

const count = async (su) => (await su.query('SELECT count(*)::int n FROM public.feedback_submissions')).rows[0].n;

describe('T2 feedback abuse controls', () => {
  it('T2.01 anon cannot insert feedback directly', async () => {
    const { db, su } = await fresh('t201');
    try {
      const anon = await db.api(null);
      await expectPgError(
        anon.query(
          `INSERT INTO public.feedback_submissions (category, message) VALUES ('food', 'direct api abuse attempt')`,
        ),
        '42501',
      );
      expect(await count(su)).toBe(0);
    } finally {
      await db.close();
    }
  });

  it('T2.02 anon and staff sessions cannot call submit_feedback', async () => {
    const { db, su } = await fresh('t202');
    try {
      const owner = await db.owner();
      const a = await createUser(su, 'admin');
      await bootstrapAdmin(owner, a);
      await expectPgError(submit(await db.api(null), clientKey(1)), '42501');
      await expectPgError(submit(await db.api(a), clientKey(1)), '42501');
    } finally {
      await db.close();
    }
  });

  it('T2.03 feedback_writer submits through the function; staff fields forced to defaults', async () => {
    const { db, su } = await fresh('t203');
    try {
      const w = await db.writer();
      await submit(w, clientKey('visitor-1'));
      const { rows } = await su.query(
        'SELECT status, internal_note, handled_by, updated_by FROM public.feedback_submissions',
      );
      expect(rows).toEqual([{ status: 'new', internal_note: null, handled_by: null, updated_by: null }]);
    } finally {
      await db.close();
    }
  });

  it('T2.04 feedback_writer cannot set staff fields directly', async () => {
    const { db, su } = await fresh('t204');
    try {
      const w = await db.writer();
      await expectPgError(
        w.query(
          `INSERT INTO public.feedback_submissions (category, message, status) VALUES ('food', 'set status myself', 'resolved')`,
        ),
        '42501',
      );
      await expectPgError(
        w.query(
          `INSERT INTO public.feedback_submissions (category, message, internal_note) VALUES ('food', 'set note myself', 'x')`,
        ),
        '42501',
      );
      expect(await count(su)).toBe(0);
    } finally {
      await db.close();
    }
  });

  it('T2.04b A-13: feedback_writer cannot insert even customer columns directly; the function is the only path', async () => {
    const { db, su } = await fresh('t204b');
    try {
      const w = await db.writer();
      await expectPgError(
        w.query(`INSERT INTO public.feedback_submissions (category, message) VALUES ('food', 'direct insert attempt')`),
        '42501',
      );
      await expectPgError(w.query(`SELECT * FROM public.feedback_rate_limits`), '42501');
      await expectPgError(w.query(`DELETE FROM public.feedback_rate_limits`), '42501');
      expect(await count(su)).toBe(0);
    } finally {
      await db.close();
    }
  });

  it('T2.05 feedback_writer cannot read feedback or touch unrelated tables or functions', async () => {
    const { db } = await fresh('t205');
    try {
      const w = await db.writer();
      await submit(w, clientKey(5));
      await expectPgError(w.query('SELECT * FROM public.feedback_submissions'), '42501');
      await expectPgError(w.query(`UPDATE public.feedback_submissions SET status = 'resolved'`), '42501');
      await expectPgError(w.query('DELETE FROM public.feedback_submissions'), '42501');
      for (const t of [
        'staff_profiles',
        'staff_invariants',
        'audit_log',
        'content_versions',
        'menu_entries',
        'offering_entries',
        'contact_entries',
        'announcements',
        'meal_periods',
      ]) {
        await expectPgError(w.query(`SELECT 1 FROM public.${t} LIMIT 1`), '42501');
      }
      await expectPgError(w.query('SELECT 1 FROM auth.users LIMIT 1'), '42501');
      await expectPgError(w.query(`SELECT public.publish_version(gen_random_uuid())`), '42501');
      await expectPgError(w.query('CREATE TABLE public.zz (id int)'), '42501');
    } finally {
      await db.close();
    }
  });

  it('T2.06 per-client limit: 10 accepted, the 11th rejected and not stored', async () => {
    const { db, su } = await fresh('t206');
    try {
      const w = await db.writer();
      const key = clientKey('same-visitor');
      for (let i = 0; i < 10; i++) await submit(w, key);
      const e = await expectPgError(submit(w, key), 'P0001');
      expect(e.hint).toBe('rate_limited_client');
      expect(await count(su)).toBe(10);
      const { rows } = await su.query('SELECT hits FROM public.feedback_rate_limits WHERE client_key = $1', [key]);
      expect(rows[0].hits).toBe(10);
    } finally {
      await db.close();
    }
  });

  it('T2.07 two different visitors are limited independently', async () => {
    const { db, su } = await fresh('t207');
    try {
      const w = await db.writer();
      const k1 = clientKey('visitor-A');
      const k2 = clientKey('visitor-B');
      for (let i = 0; i < 10; i++) {
        await submit(w, k1);
        await submit(w, k2);
      }
      await expectPgError(submit(w, k1), 'P0001');
      await expectPgError(submit(w, k2), 'P0001');
      expect(await count(su)).toBe(20);
    } finally {
      await db.close();
    }
  });

  it('T2.08 site-wide limit: the 31st submission in a minute is rejected whatever the client key', async () => {
    const { db, su } = await fresh('t208');
    try {
      const w = await db.writer();
      for (let i = 0; i < 30; i++) await submit(w, clientKey(`k${i}`));
      const e = await expectPgError(submit(w, clientKey('k30')), 'P0001');
      expect(e.hint).toBe('rate_limited_global');
      expect(await count(su)).toBe(30);
    } finally {
      await db.close();
    }
  });

  it('T2.09 concurrent: 5 writer connections x 4 overlapping calls with one key -> exactly 10 accepted', async () => {
    const { db, su } = await fresh('t209');
    try {
      const key = clientKey('busy-visitor');
      const conns = [];
      for (let i = 0; i < 5; i++) conns.push(await db.writer());
      const pids = await Promise.all(conns.map(backendPid));
      let accepted = 0;
      let rejected = 0;
      let lockWaitsSeen = 0;
      let running = true;
      const sampler = (async () => {
        while (running) {
          const { rows } = await su.query(
            `SELECT count(*)::int n FROM pg_stat_activity WHERE pid = ANY($1) AND wait_event_type = 'Lock'`,
            [pids],
          );
          lockWaitsSeen += rows[0].n;
          await sleep(2);
        }
      })();
      await Promise.all(
        conns.map(async (c) => {
          for (let i = 0; i < 4; i++) {
            await c.query('BEGIN');
            try {
              await submit(c, key);
              await sleep(15 + Math.floor(Math.random() * 15)); // hold the counter row lock
              await c.query('COMMIT');
              accepted++;
            } catch (e) {
              await c.query('ROLLBACK');
              if (e.code !== 'P0001') throw e;
              rejected++;
            }
          }
        }),
      );
      running = false;
      await sampler;
      console.log('T2.09 stats', JSON.stringify({ accepted, rejected, lockWaitsSeen }));
      expect([accepted, rejected]).toEqual([10, 10]);
      expect(await count(su)).toBe(10);
      const { rows } = await su.query('SELECT hits FROM public.feedback_rate_limits WHERE client_key = $1', [key]);
      expect(rows[0].hits).toBe(10);
      expect(lockWaitsSeen).toBeGreaterThan(0);
    } finally {
      await db.close();
    }
  });

  it('T2.10 rate rows older than 24 hours are purged by the next call', async () => {
    const { db, su } = await fresh('t210');
    try {
      await su.query(`INSERT INTO public.feedback_rate_limits VALUES ($1, now() - interval '2 days', 3)`, [
        clientKey('old'),
      ]);
      await submit(await db.writer(), clientKey('new'));
      const { rows } = await su.query('SELECT client_key FROM public.feedback_rate_limits');
      expect(rows.map((r) => r.client_key)).toEqual([clientKey('new')]);
    } finally {
      await db.close();
    }
  });

  it('T2.11 writer session has a 5 s statement timeout and a 5-connection limit', async () => {
    const { db } = await fresh('t211');
    try {
      const conns = [];
      for (let i = 0; i < 5; i++) conns.push(await db.writer());
      expect((await conns[0].query('SHOW statement_timeout')).rows[0].statement_timeout).toBe('5s');
      const sixth = new pg.Client({
        host: process.env.PGHOST ?? '/tmp',
        port: Number(process.env.PGPORT ?? 54329),
        user: 'feedback_writer',
        password: process.env.PW_FEEDBACK_WRITER,
        database: db.name,
      });
      await expectPgError(sixth.connect(), '53300');
    } finally {
      await db.close();
    }
  });

  it('T2.14 invalid client key is rejected before anything is written', async () => {
    const { db, su } = await fresh('t214');
    try {
      await expectPgError(submit(await db.writer(), 'not-a-hash'), '22023');
      expect(await count(su)).toBe(0);
    } finally {
      await db.close();
    }
  });
});

describe('T2R feedback review access', () => {
  it('T2R.01 reviewer reads and updates status; editor and anon cannot read; only admin deletes', async () => {
    const { db, su } = await fresh('t2r');
    try {
      const owner = await db.owner();
      const a = await createUser(su, 'admin');
      const r = await createUser(su, 'reviewer');
      const e = await createUser(su, 'editor');
      await bootstrapAdmin(owner, a);
      const aApi = await db.api(a);
      await activateAs(aApi, r, 'feedback_reviewer');
      await activateAs(aApi, e, 'content_editor');
      await submit(await db.writer(), clientKey('x'));
      const rApi = await db.api(r);
      const eApi = await db.api(e);
      expect((await rApi.query('SELECT count(*)::int n FROM public.feedback_submissions')).rows[0].n).toBe(1);
      expect((await eApi.query('SELECT count(*)::int n FROM public.feedback_submissions')).rows[0].n).toBe(0);
      await expectPgError((await db.api(null)).query('SELECT * FROM public.feedback_submissions'), '42501');
      const upd = await rApi.query(
        `UPDATE public.feedback_submissions SET status = 'in_review', internal_note = 'Called the kitchen'`,
      );
      expect(upd.rowCount).toBe(1);
      await expectPgError(rApi.query(`UPDATE public.feedback_submissions SET message = 'rewritten'`), '42501');
      expect((await rApi.query('DELETE FROM public.feedback_submissions')).rowCount).toBe(0);
      const { rows } = await su.query('SELECT handled_by FROM public.feedback_submissions');
      expect(rows[0].handled_by).toBe(r);
      expect((await aApi.query('DELETE FROM public.feedback_submissions')).rowCount).toBe(1);
    } finally {
      await db.close();
    }
  });
});
