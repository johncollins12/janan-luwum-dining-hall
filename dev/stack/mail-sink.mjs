// DEV/TEST ONLY. Minimal SMTP server that accepts every message from local Supabase Auth
// and saves it as a file, so tests can open password-reset emails. Never used in production.
import net from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const port = Number(process.env.MAIL_SINK_PORT);
const dir = process.env.MAIL_SINK_DIR;
mkdirSync(dir, { recursive: true });

net
  .createServer((sock) => {
    let buf = '';
    let inData = false;
    let data = '';
    const say = (line) => sock.write(line + '\r\n');
    say('220 jldh-mail-sink ESMTP');
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            writeFileSync(join(dir, `${Date.now()}-${Math.random().toString(36).slice(2)}.eml`), data);
            data = '';
            say('250 OK stored');
          } else data += (line.startsWith('..') ? line.slice(1) : line) + '\r\n';
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') {
          sock.write('250-jldh-mail-sink\r\n');
          say('250 8BITMIME');
        } else if (cmd === 'HELO' || cmd === 'MAIL' || cmd === 'RCPT' || cmd === 'RSET' || cmd === 'NOOP')
          say('250 OK');
        else if (cmd === 'DATA') {
          inData = true;
          say('354 End data with <CR><LF>.<CR><LF>');
        } else if (cmd === 'QUIT') {
          say('221 Bye');
          sock.end();
        } else say('250 OK');
      }
    });
    sock.on('error', () => {});
  })
  .listen(port, '127.0.0.1', () => console.log(`mail sink on ${port}`));
