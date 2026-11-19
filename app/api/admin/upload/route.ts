import { NextResponse, type NextRequest } from 'next/server';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { getURLFromRedirectError } from 'next/dist/client/components/redirect';
import { serverEnv } from '@/lib/env';
import { UPLOAD_KINDS, type UploadKind } from '@/lib/upload-kinds';
import { addProduct, updateProduct, uploadGalleryPhoto, uploadMealPhoto } from '@/app/admin/actions';

/**
 * Photo uploads (decision A-35). Kept outside /admin so the session middleware, which Netlify
 * runs as an edge function in front of every /admin request, never handles photo bodies:
 * on the live site, upload requests through it failed before reaching the server.
 * The upload actions themselves (validation, permissions, processing, saving) are unchanged.
 */
export const dynamic = 'force-dynamic';

const ACTIONS: Record<UploadKind, (form: FormData) => Promise<void>> = {
  gallery: uploadGalleryPhoto,
  meal: uploadMealPhoto,
  productAdd: addProduct,
  productUpdate: updateProduct,
};

export async function POST(request: NextRequest) {
  // Cross-site request protection (server actions do this automatically; this route must do it
  // itself). Browsers mark same-site requests with Sec-Fetch-Site; some omit Origin on them.
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  let originHost = '';
  try {
    originHost = origin && origin !== 'null' ? new URL(origin).host : '';
  } catch {
    originHost = '';
  }
  const sameOrigin = originHost
    ? originHost === host || originHost === new URL(serverEnv().SITE_URL).host
    : fetchSite === 'same-origin';
  if (!sameOrigin || (fetchSite && fetchSite !== 'same-origin')) {
    return NextResponse.json({ error: 'Request refused.' }, { status: 403 });
  }
  const kind = request.nextUrl.searchParams.get('kind') as UploadKind | null;
  if (!kind || !UPLOAD_KINDS.includes(kind)) {
    return NextResponse.json({ error: 'Unknown upload.' }, { status: 400 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'The upload could not be read. Please try again.' }, { status: 400 });
  }
  try {
    await ACTIONS[kind](form);
  } catch (error) {
    if (isRedirectError(error)) {
      const url = getURLFromRedirectError(error);
      // The actions always finish by sending the browser to a portal page (or sign-in).
      if (url.startsWith('/admin')) return NextResponse.json({ url }, { headers: { 'Cache-Control': 'no-store' } });
    }
    console.error('upload failed', kind, error);
    return NextResponse.json({ error: 'The upload could not be completed. Please try again.' }, { status: 500 });
  }
  return NextResponse.json({ url: '/admin' }, { headers: { 'Cache-Control': 'no-store' } });
}
