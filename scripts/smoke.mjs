// Post-deployment smoke test. Read-only: GET requests only, no sign-in, no data written.
//   node scripts/smoke.mjs https://<domain>
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('usage: node scripts/smoke.mjs <base-url>');
  process.exit(2);
}
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

const pages = ['/', '/menu', '/meal-plans', '/about', '/feedback', '/contact', '/privacy'];
for (const p of pages) {
  const r = await fetch(base + p, { redirect: 'manual' });
  const html = await r.text();
  check(`GET ${p} is 200`, r.status === 200, String(r.status));
  check(`${p} names the dining hall`, html.includes('Janani Luwum Dining Hall'));
  // No API keys or JWTs in delivered HTML (the app never sends Supabase keys to browsers).
  check(
    `${p} contains no JWT or secret key`,
    !/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./.test(html) && !/sb_secret_|sb_publishable_/.test(html),
  );
  if (p === '/') {
    const h = r.headers;
    check(
      'CSP present with frame-ancestors none',
      (h.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"),
    );
    check('X-Frame-Options DENY', h.get('x-frame-options') === 'DENY');
    check('nosniff', h.get('x-content-type-options') === 'nosniff');
    check('HSTS', (h.get('strict-transport-security') ?? '').includes('max-age='));
    check('no X-Powered-By', !h.get('x-powered-by'));
  }
}
const health = await fetch(base + '/api/health');
check(
  'health 200 with database ok',
  health.status === 200 && (await health.json()).database === 'ok',
  String(health.status),
);
const admin = await fetch(base + '/admin', { redirect: 'manual' });
check(
  '/admin requires sign-in (redirect)',
  [302, 303, 307, 308].includes(admin.status) && (admin.headers.get('location') ?? '').includes('/admin/login'),
  `${admin.status} ${admin.headers.get('location')}`,
);
const login = await fetch(base + '/admin/login');
check('/admin/login is noindex', (login.headers.get('x-robots-tag') ?? '').includes('noindex'));
if (base.startsWith('https://')) {
  const insecure = await fetch(base.replace('https://', 'http://'), { redirect: 'manual' }).catch(() => null);
  check('http redirects to https', !insecure || [301, 302, 307, 308].includes(insecure.status));
}
let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  (${r.detail})`}`);
}
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
