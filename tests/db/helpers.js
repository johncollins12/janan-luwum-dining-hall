// Test helpers. Each test file gets its own copy of the clean template database.
// Clients connect the way the real system does:
//   api(userId)  -> login role 'authenticator', SET ROLE authenticated (or anon), JWT claims set
//   writer()     -> login role 'feedback_writer' (direct pooled connection in production)
//   owner()      -> 'app_owner', the migration/owner role (owner procedures only)
//   superuser()  -> fixture setup that the platform itself would do (e.g. auth.users inserts)
import pg from 'pg';
import { randomUUID, createHash } from 'node:crypto';

const HOST = process.env.PGHOST ?? '/tmp';
const PORT = Number(process.env.PGPORT ?? 54329);
const TEMPLATE = process.env.TEMPLATE_DB ?? 'jldh_template';
const SUPERUSER = process.env.PGSUPERUSER ?? 'postgres';
const pw = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} not set: run tests through scripts/test-db.sh`);
  return v;
};

function client(user, database, password) {
  return new pg.Client({ host: HOST, port: PORT, user, database, password });
}

export async function createTestDb(tag) {
  const name = `jldh_t_${tag}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`.toLowerCase();
  const admin = client(SUPERUSER, 'postgres');
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE} OWNER app_owner`);
  await admin.end();
  const opened = [];
  const open = async (c) => {
    await c.connect();
    opened.push(c);
    return c;
  };

  const ctx = {
    name,
    async superuser() {
      return open(client(SUPERUSER, name));
    },
    async owner() {
      return open(client('app_owner', name, pw('PW_APP_OWNER')));
    },
    async writer() {
      return open(client('feedback_writer', name, pw('PW_FEEDBACK_WRITER')));
    },
    // Simulates a Supabase API request: authenticator login, role switch, JWT claims.
    async api(userId = null) {
      const c = await open(client('authenticator', name, pw('PW_AUTHENTICATOR')));
      const role = userId ? 'authenticated' : 'anon';
      const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
      await c.query(`SELECT set_config('request.jwt.claims', $1, false)`, [claims]);
      await c.query(`SET ROLE ${role}`);
      return c;
    },
    async close() {
      for (const c of opened) {
        try {
          await c.end();
        } catch {
          /* already closed */
        }
      }
      const a = client(SUPERUSER, 'postgres');
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await a.end();
    },
  };
  return ctx;
}

// Creates an auth user row directly (as Supabase Auth would); our trigger creates a pending profile.
export async function createUser(su, label) {
  const id = randomUUID();
  await su.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)`, [
    id,
    `${label}-${id.slice(0, 8)}@example.test`,
    { full_name: label },
  ]);
  return id;
}

// Owner procedure: make the first Administrator and mark the system bootstrapped.
export async function bootstrapAdmin(owner, id) {
  await owner.query(`UPDATE public.staff_profiles SET role = 'administrator', status = 'active' WHERE id = $1`, [id]);
  await owner.query(`UPDATE public.staff_invariants SET bootstrapped = true WHERE id = 1`);
}

// Activates a user with a role through the real Administrator function.
export async function activateAs(adminApi, id, role) {
  await adminApi.query(`SELECT public.activate_staff($1, $2)`, [id, role]);
}

export async function expectPgError(promise, code) {
  try {
    await promise;
  } catch (e) {
    if (code && e.code !== code) {
      throw new Error(`expected SQLSTATE ${code}, got ${e.code}: ${e.message}`);
    }
    return e;
  }
  throw new Error(`expected SQLSTATE ${code ?? '(any)'}, but the statement succeeded`);
}

export function clientKey(seed) {
  return createHash('sha256').update(String(seed)).digest('hex');
}

export async function adminCounts(su) {
  const { rows } = await su.query(`
    SELECT (SELECT active_admins FROM public.staff_invariants WHERE id = 1) AS counter,
           (SELECT count(*)::int FROM public.staff_profiles WHERE role = 'administrator' AND status = 'active') AS actual,
           public.check_staff_invariants() AS consistent`);
  return rows[0];
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Waits until the given backend pid is blocked on a lock (proves real overlap).
export async function waitUntilBlocked(monitor, pid, timeoutMs = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { rows } = await monitor.query(`SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1`, [pid]);
    if (rows[0]?.wait_event_type === 'Lock') return true;
    await sleep(20);
  }
  return false;
}

export async function backendPid(c) {
  const { rows } = await c.query('SELECT pg_backend_pid() AS pid');
  return rows[0].pid;
}
