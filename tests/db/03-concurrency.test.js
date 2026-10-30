// Acceptance item 4: concurrent Administrator protection (v3 section 9.3, T3.x).
// Every overlapping scenario proves overlap by observing, from a monitor connection,
// that a session is blocked on a lock before the other commits.
import { describe, it, expect } from 'vitest';
import {
  createTestDb,
  createUser,
  bootstrapAdmin,
  activateAs,
  expectPgError,
  adminCounts,
  waitUntilBlocked,
  backendPid,
  sleep,
} from './helpers.js';

async function setup(tag, nAdmins, nOthers = 0) {
  const db = await createTestDb(tag);
  const su = await db.superuser();
  const owner = await db.owner();
  const admins = [];
  for (let i = 0; i < nAdmins; i++) admins.push(await createUser(su, `admin${i}`));
  await bootstrapAdmin(owner, admins[0]);
  const a0 = await db.api(admins[0]);
  for (const id of admins.slice(1)) await activateAs(a0, id, 'administrator');
  const others = [];
  for (let i = 0; i < nOthers; i++) {
    const id = await createUser(su, `staff${i}`);
    await activateAs(a0, id, 'content_editor');
    others.push(id);
  }
  return { db, su, owner, admins, others };
}

const status = async (su, id) =>
  (await su.query('SELECT role, status FROM public.staff_profiles WHERE id = $1', [id])).rows[0];

describe('T3 concurrent Administrator protection', () => {
  it('T3.01 sequential baseline: cannot remove the last active Administrator', async () => {
    const {
      db,
      su,
      admins: [a, b],
    } = await setup('t301', 2);
    try {
      const sa = await db.api(a);
      await sa.query('SELECT public.deactivate_staff($1)', [b]);
      const err = await expectPgError(sa.query('SELECT public.deactivate_staff($1)', [a]), '23514');
      expect(err.constraint).toBe('at_least_one_active_admin');
      await expectPgError(sa.query(`SELECT public.set_staff_role($1, 'content_editor')`, [a]), '23514');
      expect(await adminCounts(su)).toEqual({ counter: 1, actual: 1, consistent: true });
    } finally {
      await db.close();
    }
  });

  for (const [id, fn] of [
    ['T3.02', (s, target) => s.query('SELECT public.deactivate_staff($1)', [target])],
    ['T3.03', (s, target) => s.query(`SELECT public.set_staff_role($1, 'content_editor')`, [target])],
  ]) {
    it(`${id} A and B remove each other in overlapping transactions; exactly one survives`, async () => {
      const {
        db,
        su,
        admins: [a, b],
      } = await setup(id.toLowerCase().replace('.', ''), 2);
      try {
        const s1 = await db.api(a);
        const s2 = await db.api(b);
        const pid2 = await backendPid(s2);
        await s1.query('BEGIN');
        await fn(s1, b); // S1 holds its locks, uncommitted
        await s2.query('BEGIN');
        const p2 = fn(s2, a).then(
          () => null,
          (e) => e,
        );
        expect(await waitUntilBlocked(su, pid2)).toBe(true); // genuine overlap
        await s1.query('COMMIT');
        const e2 = await p2;
        expect(e2?.code).toBe('42501'); // B lost authority while waiting
        await s2.query('ROLLBACK');
        expect(await adminCounts(su)).toEqual({ counter: 1, actual: 1, consistent: true });
        expect((await status(su, a)).status).toBe('active');
      } finally {
        await db.close();
      }
    });
  }

  it('T3.04 A and B demote themselves concurrently; the counter CHECK stops the second', async () => {
    const {
      db,
      su,
      admins: [a, b],
    } = await setup('t304', 2);
    try {
      const s1 = await db.api(a);
      const s2 = await db.api(b);
      const pid2 = await backendPid(s2);
      await s1.query('BEGIN');
      await s1.query(`SELECT public.set_staff_role($1, 'content_editor')`, [a]);
      await s2.query('BEGIN');
      const p2 = s2.query(`SELECT public.set_staff_role($1, 'content_editor')`, [b]).then(
        () => null,
        (e) => e,
      );
      expect(await waitUntilBlocked(su, pid2)).toBe(true);
      await s1.query('COMMIT');
      const e2 = await p2;
      expect(e2?.code).toBe('23514');
      expect(e2?.constraint).toBe('at_least_one_active_admin');
      await s2.query('ROLLBACK');
      expect(await adminCounts(su)).toEqual({ counter: 1, actual: 1, consistent: true });
      expect((await status(su, b)).role).toBe('administrator');
    } finally {
      await db.close();
    }
  });

  for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
    it(`T3.05 as T3.04 with the second session at ${level}: serialization failure, invariant holds`, async () => {
      const {
        db,
        su,
        admins: [a, b],
      } = await setup(`t305${level[0]}`, 2);
      try {
        const s1 = await db.api(a);
        const s2 = await db.api(b);
        const pid2 = await backendPid(s2);
        await s1.query('BEGIN');
        await s1.query(`SELECT public.set_staff_role($1, 'content_editor')`, [a]);
        await s2.query(`BEGIN ISOLATION LEVEL ${level}`);
        const p2 = s2.query(`SELECT public.set_staff_role($1, 'content_editor')`, [b]).then(
          () => null,
          (e) => e,
        );
        expect(await waitUntilBlocked(su, pid2)).toBe(true);
        await s1.query('COMMIT');
        const e2 = await p2;
        expect(e2?.code).toBe('40001');
        await s2.query('ROLLBACK');
        expect(await adminCounts(su)).toEqual({ counter: 1, actual: 1, consistent: true });
      } finally {
        await db.close();
      }
    });
  }

  it('T3.06 three Administrators demote themselves at once: exactly two commit', async () => {
    const { db, su, admins } = await setup('t306', 3);
    try {
      const sessions = [];
      for (const id of admins) {
        const s = await db.api(id);
        sessions.push({ id, s, pid: await backendPid(s) });
        await s.query('BEGIN');
      }
      const pending = sessions.map((x) => ({
        ...x,
        p: x.s.query(`SELECT public.set_staff_role($1, 'content_editor')`, [x.id]).then(
          () => ({ ok: true }),
          (e) => ({ ok: false, e }),
        ),
      }));
      // Wait until two sessions are genuinely blocked behind the first.
      const start = Date.now();
      let blocked = 0;
      while (Date.now() - start < 5000) {
        const { rows } = await su.query(
          `SELECT count(*)::int n FROM pg_stat_activity WHERE pid = ANY($1) AND wait_event_type = 'Lock'`,
          [sessions.map((x) => x.pid)],
        );
        blocked = rows[0].n;
        if (blocked === 2) break;
        await sleep(20);
      }
      expect(blocked).toBe(2);
      let commits = 0;
      let failures = 0;
      const left = new Set(pending);
      while (left.size) {
        const done = await Promise.race([...left].map((x) => x.p.then((r) => ({ x, r }))));
        left.delete(done.x);
        if (done.r.ok) {
          await done.x.s.query('COMMIT');
          commits++;
        } else {
          expect(done.r.e.code).toBe('23514');
          await done.x.s.query('ROLLBACK');
          failures++;
        }
      }
      expect([commits, failures]).toEqual([2, 1]);
      expect(await adminCounts(su)).toEqual({ counter: 1, actual: 1, consistent: true });
    } finally {
      await db.close();
    }
  });

  it('T3.07 stress: 4 workers x 500 random staff changes; invariant and counter hold after every commit', async () => {
    const { db, su, admins, others } = await setup('t307', 3, 3);
    const users = [...admins, ...others];
    const roles = ['administrator', 'content_editor', 'feedback_reviewer'];
    const stats = {
      commits: 0,
      expectedErrors: 0,
      byCode: {},
      deadlocks: 0,
      serialization: 0,
      lockWaitsSeen: 0,
      violations: 0,
    };
    let running = true;
    // Background sampler: proves sessions really overlapped on locks.
    const sampler = (async () => {
      const mon = await db.superuser();
      while (running) {
        const { rows } = await mon.query(
          `SELECT count(*)::int n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        stats.lockWaitsSeen += rows[0].n;
        await sleep(2);
      }
    })();
    try {
      const workers = [];
      for (let w = 0; w < 4; w++) {
        workers.push(
          (async () => {
            const sess = {};
            for (const id of users) sess[id] = await db.api(id);
            for (let i = 0; i < 500; i++) {
              const { rows: adm } = await su.query(
                `SELECT id FROM public.staff_profiles WHERE role = 'administrator' AND status = 'active'`,
              );
              const pool = Math.random() < 0.8 && adm.length ? adm.map((x) => x.id) : users;
              const caller = pool[Math.floor(Math.random() * pool.length)];
              const target = users[Math.floor(Math.random() * users.length)];
              const s = sess[caller];
              const r = Math.random();
              await s.query('BEGIN');
              try {
                if (r < 0.03) await s.query('SELECT public.deactivate_staff($1)', [target]);
                else
                  await s.query('SELECT public.set_staff_role($1, $2)', [target, roles[Math.floor(Math.random() * 3)]]);
                await sleep(Math.floor(Math.random() * 3));
                await s.query('COMMIT');
                stats.commits++;
                const c = await adminCounts(su);
                if (c.actual < 1 || !c.consistent) stats.violations++;
              } catch (e) {
                await s.query('ROLLBACK');
                stats.byCode[e.code] = (stats.byCode[e.code] ?? 0) + 1;
                if (e.code === '40P01') stats.deadlocks++;
                else if (e.code === '40001') stats.serialization++;
                else if (['42501', 'P0001', '23514'].includes(e.code)) stats.expectedErrors++;
                else throw e;
              }
            }
          })(),
        );
      }
      await Promise.all(workers);
      running = false;
      await sampler;
      const final = await adminCounts(su);
      console.log('T3.07 stats', JSON.stringify({ ...stats, final }));
      expect(stats.violations).toBe(0);
      expect(stats.deadlocks).toBe(0);
      expect(final.actual).toBeGreaterThanOrEqual(1);
      expect(final.consistent).toBe(true);
      expect(stats.lockWaitsSeen).toBeGreaterThan(0);
      expect(stats.commits).toBeGreaterThan(0);
    } finally {
      running = false;
      await db.close();
    }
  }, 180_000);

  it('T3.08 owner procedures touching two rows in opposite order: deadlock aborts one, invariant holds', async () => {
    const {
      db,
      su,
      admins: [a, b, c],
    } = await setup('t308', 3);
    try {
      const o1 = await db.owner();
      const o2 = await db.owner();
      await o1.query('BEGIN');
      await o2.query('BEGIN');
      await o1.query(`UPDATE public.staff_profiles SET full_name = 'x1' WHERE id = $1`, [a]);
      await o2.query(`UPDATE public.staff_profiles SET full_name = 'y1' WHERE id = $1`, [b]);
      const p1 = o1.query(`UPDATE public.staff_profiles SET role = 'content_editor' WHERE id = $1`, [b]).then(
        () => null,
        (e) => e,
      );
      const p2 = o2.query(`UPDATE public.staff_profiles SET role = 'content_editor' WHERE id = $1`, [a]).then(
        () => null,
        (e) => e,
      );
      const [e1, e2] = await Promise.all([p1, p2]);
      const codes = [e1?.code ?? 'ok', e2?.code ?? 'ok'].sort();
      expect(codes).toEqual(['40P01', 'ok']);
      await o1.query(e1 ? 'ROLLBACK' : 'COMMIT');
      await o2.query(e2 ? 'ROLLBACK' : 'COMMIT');
      expect(await adminCounts(su)).toEqual({ counter: 2, actual: 2, consistent: true });
      expect((await status(su, c)).role).toBe('administrator');
    } finally {
      await db.close();
    }
  });

  it('T3.09 drift detector reports a mismatch if the counter trigger is disabled', async () => {
    const {
      db,
      su,
      owner,
      admins: [, b],
    } = await setup('t309', 2);
    try {
      await owner.query('ALTER TABLE public.staff_profiles DISABLE TRIGGER a20_admin_counter');
      await owner.query(`UPDATE public.staff_profiles SET role = 'content_editor' WHERE id = $1`, [b]);
      expect((await adminCounts(su)).consistent).toBe(false);
      await owner.query('ALTER TABLE public.staff_profiles ENABLE TRIGGER a20_admin_counter');
    } finally {
      await db.close();
    }
  });

  it('T3.10 owner cannot zero the counter after bootstrap or un-bootstrap', async () => {
    const { db, owner } = await setup('t310', 1);
    try {
      await expectPgError(owner.query('UPDATE public.staff_invariants SET active_admins = 0 WHERE id = 1'), '23514');
      await expectPgError(owner.query('UPDATE public.staff_invariants SET bootstrapped = false WHERE id = 1'), '42501');
      await expectPgError(owner.query('DELETE FROM public.staff_invariants'), '42501');
    } finally {
      await db.close();
    }
  });
});
