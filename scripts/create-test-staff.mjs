// LOCAL/TEST ONLY. Creates staff accounts through the real Supabase Auth admin API using
// the local service key, then bootstraps the first Administrator with the documented
// owner SQL procedure. Writes credentials to the given JSON file (git-ignored path).
// In production, staff are invited from the Supabase dashboard; the app never holds this key.
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

const out = process.argv[2];
if (!out) throw new Error('usage: create-test-staff.mjs <output.json>');
const gw = `http://127.0.0.1:${process.env.GATEWAY_PORT}`;
const service = process.env.SUPABASE_SERVICE_KEY_TEST_ONLY;
const people = {
  admin: 'Test Administrator',
  editor: 'Test Editor',
  reviewer: 'Test Reviewer',
  pending: 'Test Pending',
  spare: 'Test Spare',
};
const creds = {};
for (const [key, full_name] of Object.entries(people)) {
  const email = `${key}@staff.test`;
  const password = `T-${randomBytes(12).toString('hex')}`;
  const res = await fetch(`${gw}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`create ${key}: ${res.status} ${JSON.stringify(body)}`);
  creds[key] = { id: body.id, email, password, full_name };
}

const owner = new pg.Client({
  host: process.env.PGTCPHOST,
  port: Number(process.env.PGPORT),
  database: process.env.DEV_DB,
  user: 'app_owner',
  password: process.env.PW_APP_OWNER,
});
await owner.connect();
// Documented bootstrap procedure (docs/OPERATIONS.md): first Administrator, then mark bootstrapped.
await owner.query(`UPDATE public.staff_profiles SET role = 'administrator', status = 'active' WHERE id = $1`, [
  creds.admin.id,
]);
await owner.query(`UPDATE public.staff_invariants SET bootstrapped = true WHERE id = 1`);
// Editor and reviewer are activated directly here only to save test time; the e2e suite
// exercises activation through the portal with the "spare" account.
await owner.query(`UPDATE public.staff_profiles SET status = 'active', role = 'content_editor' WHERE id = $1`, [
  creds.editor.id,
]);
await owner.query(`UPDATE public.staff_profiles SET status = 'active', role = 'feedback_reviewer' WHERE id = $1`, [
  creds.reviewer.id,
]);
await owner.end();
writeFileSync(out, JSON.stringify(creds, null, 2), { mode: 0o600 });
console.log(`created ${Object.keys(creds).length} test staff accounts`);
