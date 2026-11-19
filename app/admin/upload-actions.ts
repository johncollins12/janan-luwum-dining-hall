'use server';

// Decision A-34. Photo uploads answer with a short "go to this page" result instead of a
// server-side redirect. With a redirect, Next.js fetches the next page on the server and
// streams it back inside the same reply; on the live site that reply was lost after the
// photo had been saved ("TypeError: Failed to fetch"). The browser now opens the page itself.
// The upload actions themselves (validation, permissions, processing, saving) are unchanged.
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { getURLFromRedirectError } from 'next/dist/client/components/redirect';
import { addProduct, updateProduct, uploadGalleryPhoto, uploadMealPhoto } from './actions';

const UPLOADS = {
  gallery: uploadGalleryPhoto,
  meal: uploadMealPhoto,
  productAdd: addProduct,
  productUpdate: updateProduct,
} as const;

export type UploadKind = keyof typeof UPLOADS;

export async function runUpload(kind: UploadKind, form: FormData): Promise<{ url: string }> {
  const action = UPLOADS[kind];
  if (!action) throw new Error('Unknown upload');
  try {
    await action(form);
  } catch (error) {
    if (isRedirectError(error)) {
      const url = getURLFromRedirectError(error);
      // Only ever send the browser to a portal page.
      if (url.startsWith('/admin')) return { url };
    }
    throw error;
  }
  return { url: '/admin' };
}
