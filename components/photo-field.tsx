'use client';

import { useRef, useState } from 'react';

/** Longest side sent to the server; the server stores at most 1600 px, so nothing visible is lost. */
const MAX_SIDE = 2000;
/** Stay well under the 5 MB server-action limit and Netlify's ~6 MB request limit. */
const TARGET_BYTES = 3 * 1024 * 1024;
const SERVER_MAX_BYTES = 4 * 1024 * 1024;

async function shrink(file: File): Promise<File | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null; // a format this browser cannot decode; the server will explain if it is not allowed
  }
  try {
    for (const [side, quality] of [
      [MAX_SIDE, 0.88],
      [MAX_SIDE, 0.75],
      [1600, 0.7],
      [1280, 0.65],
    ] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= TARGET_BYTES) {
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

/**
 * Photo upload field (decision A-31). Phone photos are often 3-10 MB, above the upload limit,
 * so the browser shrinks them before sending. While it works, the field is marked invalid so
 * the form cannot be submitted half-ready.
 */
export function PhotoField({
  id,
  name = 'photo',
  required = false,
  className = 'text-sm',
}: {
  id: string;
  name?: string;
  required?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  async function onChange() {
    const input = ref.current;
    const file = input?.files?.[0];
    if (!input || !file) {
      input?.setCustomValidity('');
      setStatus(null);
      return;
    }
    const small = file.size <= 1.5 * 1024 * 1024 && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (small) {
      input.setCustomValidity('');
      setStatus(null);
      return;
    }
    input.setCustomValidity('The photo is still being prepared. Please wait a moment.');
    setStatus({ tone: 'info', text: 'Preparing photo…' });
    const shrunk = await shrink(file).catch(() => null);
    if (input.files?.[0] !== file) return; // the person chose another file meanwhile
    if (shrunk) {
      const dt = new DataTransfer();
      dt.items.add(shrunk);
      input.files = dt.files;
      input.setCustomValidity('');
      setStatus({ tone: 'info', text: `Photo ready (${(shrunk.size / 1024 / 1024).toFixed(1)} MB).` });
    } else if (file.size > SERVER_MAX_BYTES) {
      input.setCustomValidity('This photo could not be prepared. Try exporting it as JPEG or PNG.');
      setStatus({ tone: 'error', text: 'This photo could not be prepared. Try exporting it as JPEG or PNG.' });
      input.reportValidity();
    } else {
      input.setCustomValidity('');
      setStatus(null);
    }
  }

  return (
    <>
      <input
        ref={ref}
        id={id}
        name={name}
        type="file"
        accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.gif,.ico"
        required={required}
        className={className}
        onChange={onChange}
        aria-describedby={`${id}-status`}
      />
      <span
        id={`${id}-status`}
        role="status"
        className={`block text-sm ${status?.tone === 'error' ? 'text-red-800' : 'text-navy-700'}`}
      >
        {status?.text ?? ''}
      </span>
    </>
  );
}
