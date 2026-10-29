import { NextResponse } from 'next/server';
import { publicClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Liveness and database reachability for smoke tests and uptime monitoring. Reveals no details. */
export async function GET() {
  let database: 'ok' | 'unavailable' = 'unavailable';
  try {
    const { error } = await publicClient().from('meal_periods').select('code').limit(1);
    if (!error) database = 'ok';
  } catch {
    database = 'unavailable';
  }
  return NextResponse.json(
    { status: database === 'ok' ? 'ok' : 'degraded', database },
    { status: database === 'ok' ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
