// DEV/TEST ONLY. Minimal stand-in for Supabase Storage (the real service is not available
// in the build sandbox). It implements the two calls the app uses:
//   POST /object/<bucket>/<path>          upload (raw body), as the caller's JWT role
//   GET  /object/public/<bucket>/<path>   public download
// Uploads are recorded in storage.objects through Postgres AS THE CALLER (JWT role and
// claims), so the app's real storage.objects RLS policy decides who may upload, as on Supabase.
import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import pg from 'pg';

const port = Number(process.env.STORAGE_MOCK_PORT);
const root = process.env.STORAGE_MOCK_DIR;
const secret = process.env.JWT_SECRET;
// Upload records are written AS THE CALLER (authenticator + SET ROLE + JWT claims), so the
// app's storage.objects policy decides. Bucket settings are read with a service connection,
// as Supabase Storage reads them with its own service account.
const pool = new pg.Pool({
  host: process.env.PGTCPHOST,
  port: Number(process.env.PGPORT),
  database: process.env.DEV_DB,
  user: 'authenticator',
  password: process.env.PW_AUTHENTICATOR,
  max: 4,
});
const service = new pg.Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT),
  database: process.env.DEV_DB,
  user: process.env.PGSUPERUSER,
  max: 2,
});

function verifyJwt(token) {
  const [h, p, s] = (token ?? '').split('.');
  if (!h || !p || !s) return null;
  const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest();
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (claims.exp && claims.exp * 1000 < Date.now()) return null;
  return claims;
}

const safePath = (bucket, name) => {
  const full = normalize(join(root, bucket, name));
  if (!full.startsWith(normalize(join(root, bucket)) + '/')) throw new Error('bad path');
  return full;
};
const json = (res, status, body) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const pub = url.pathname.match(/^\/object\/public\/([^/]+)\/(.+)$/);
      if (req.method === 'GET' && pub) {
        const [, bucket, name] = pub;
        const { rows } = await service.query(
          `SELECT b.public, o.metadata->>'mimetype' AS mime FROM storage.buckets b
         LEFT JOIN storage.objects o ON o.bucket_id = b.id AND o.name = $2 WHERE b.id = $1`,
          [bucket, decodeURIComponent(name)],
        );
        const file = safePath(bucket, decodeURIComponent(name));
        if (!rows[0]?.public || !rows[0].mime || !existsSync(file)) return json(res, 404, { error: 'not_found' });
        res.writeHead(200, { 'content-type': rows[0].mime, 'cache-control': 'public, max-age=31536000, immutable' });
        return res.end(readFileSync(file));
      }
      const up = url.pathname.match(/^\/object\/([^/]+)\/(.+)$/);
      if (req.method === 'POST' && up) {
        const [, bucket, raw] = up;
        const name = decodeURIComponent(raw);
        const claims = verifyJwt((req.headers.authorization ?? '').replace(/^Bearer /, ''));
        if (!claims) return json(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid JWT' });
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = Buffer.concat(chunks);
        const mime = String(req.headers['content-type'] ?? 'application/octet-stream');
        const {
          rows: [b],
        } = await service.query('SELECT file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = $1', [
          bucket,
        ]);
        if (!b) return json(res, 404, { statusCode: '404', error: 'Bucket not found' });
        if (b.file_size_limit && body.length > Number(b.file_size_limit))
          return json(res, 413, { statusCode: '413', error: 'Payload too large' });
        if (b.allowed_mime_types && !b.allowed_mime_types.includes(mime))
          return json(res, 415, { statusCode: '415', error: 'invalid_mime_type' });
        const role = claims.role === 'authenticated' ? 'authenticated' : 'anon';
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
          await c.query(`SET LOCAL ROLE ${role}`);
          await c.query(
            `INSERT INTO storage.objects (bucket_id, name, owner, owner_id, metadata) VALUES ($1, $2, $3, $4, $5)`,
            [bucket, name, claims.sub ?? null, claims.sub ?? null, { mimetype: mime, size: body.length }],
          );
          await c.query('COMMIT');
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          if (e.code === '42501')
            return json(res, 403, {
              statusCode: '403',
              error: 'Unauthorized',
              message: 'new row violates row-level security policy',
            });
          if (e.code === '23505')
            return json(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
          throw e;
        } finally {
          c.release();
        }
        const file = safePath(bucket, name);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, body);
        return json(res, 200, { Key: `${bucket}/${name}` });
      }
      json(res, 404, { error: 'no route' });
    } catch (e) {
      console.error('storage mock error', e.message);
      if (!res.headersSent) json(res, 500, { error: 'internal' });
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`storage mock on ${port}`));
