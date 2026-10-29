import 'server-only';
import { Pool } from 'pg';
import { serverEnv } from '@/lib/env';
import type { FeedbackInput } from '@/lib/validation';

// One small pool per server instance, as the least-privilege role feedback_writer
// (EXECUTE on submit_feedback only; 5 connections and a 5 s timeout set on the role).
let pool: Pool | undefined;
function writerPool(): Pool {
  pool ??= new Pool({
    connectionString: serverEnv().FEEDBACK_DATABASE_URL,
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });
  return pool;
}

export type WriteResult = { ok: true } | { ok: false; reason: 'rate_limited' | 'unavailable' };

export async function writeFeedback(key: string, input: FeedbackInput): Promise<WriteResult> {
  try {
    await writerPool().query(
      'SELECT public.submit_feedback($1, $2, $3, $4::smallint, $5, $6, $7, $8)',
      [
        key,
        input.category,
        input.message,
        input.rating ?? null,
        input.customer_group ?? null,
        input.name ?? null,
        input.contact ?? null,
        input.consent_to_contact,
      ],
    );
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string; hint?: string };
    if (err.code === 'P0001' && (err.hint === 'rate_limited_client' || err.hint === 'rate_limited_global')) {
      return { ok: false, reason: 'rate_limited' };
    }
    // Log only the error code: never the message text, name or contact details.
    console.error('feedback write failed', { code: err.code ?? 'unknown' });
    return { ok: false, reason: 'unavailable' };
  }
}
