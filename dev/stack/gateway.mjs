// DEV/TEST ONLY. Minimal stand-in for Supabase's API gateway:
//   /auth/v1/*  -> Supabase Auth (GoTrue) binary
//   /rest/v1/*  -> PostgREST binary
// Like Supabase's gateway, it rejects requests without a recognised `apikey` header.
import http from 'node:http';

const port = Number(process.env.GATEWAY_PORT);
const routes = {
  '/auth/v1': Number(process.env.AUTH_PORT),
  '/rest/v1': Number(process.env.REST_PORT),
  '/storage/v1': Number(process.env.STORAGE_MOCK_PORT),
};
const validKeys = new Set([process.env.SUPABASE_PUBLISHABLE_KEY, process.env.SUPABASE_SERVICE_KEY_TEST_ONLY]);

http
  .createServer((req, res) => {
    const prefix = Object.keys(routes).find(
      (p) => req.url === p || req.url.startsWith(p + '/') || req.url.startsWith(p + '?'),
    );
    if (!prefix) {
      res.writeHead(404).end('{"message":"no route"}');
      return;
    }
    // Public Storage objects are downloadable without a key, as on Supabase.
    const publicObject = req.method === 'GET' && req.url.startsWith('/storage/v1/object/public/');
    // Email links (password recovery) are opened by people, without an API key, as on Supabase.
    const emailLink = req.method === 'GET' && req.url.startsWith('/auth/v1/verify?');
    if (!publicObject && !emailLink && !validKeys.has(req.headers.apikey)) {
      res.writeHead(401, { 'content-type': 'application/json' }).end('{"message":"Invalid API key"}');
      return;
    }
    const headers = { ...req.headers };
    // Like Supabase's gateway: no Authorization header means "use the API key".
    if (!headers.authorization && req.headers.apikey) headers.authorization = `Bearer ${req.headers.apikey}`;
    delete headers.host;
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: routes[prefix],
        method: req.method,
        path: req.url.slice(prefix.length) || '/',
        headers,
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end('{"message":"upstream unavailable"}');
    });
    req.pipe(upstream);
  })
  .listen(port, '127.0.0.1', () => console.log(`gateway on ${port}`));
