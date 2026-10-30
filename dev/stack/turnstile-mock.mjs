// DEV/TEST ONLY. Stand-in for https://challenges.cloudflare.com/turnstile/v0/siteverify,
// which is unreachable from the build sandbox. It honours Cloudflare's documented test
// secret keys: "1x...AA" always passes, "2x...AA" always fails. Production config
// validation (lib/env.ts) refuses any verify URL other than Cloudflare's.
import http from 'node:http';

const PASS = '1x0000000000000000000000000000000AA';
const FAIL = '2x0000000000000000000000000000000AA';
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const port = Number(process.env.TURNSTILE_MOCK_PORT);

http
  .createServer((req, res) => {
    if (req.method !== 'POST' || !req.url.startsWith('/turnstile/v0/siteverify')) {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 1e5) req.destroy();
    });
    req.on('end', () => {
      const f = new URLSearchParams(body);
      const secret = f.get('secret');
      const token = f.get('response');
      let out;
      if (secret === PASS && token === DUMMY_TOKEN) {
        out = {
          success: true,
          hostname: 'localhost',
          action: 'feedback',
          challenge_ts: new Date().toISOString(),
          'error-codes': [],
        };
      } else if (secret === FAIL || secret === PASS) {
        out = { success: false, 'error-codes': [token ? 'invalid-input-response' : 'missing-input-response'] };
      } else {
        out = { success: false, 'error-codes': ['invalid-input-secret'] };
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out));
    });
  })
  .listen(port, '127.0.0.1', () => console.log(`turnstile mock on ${port}`));
