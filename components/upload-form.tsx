'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type { UploadKind } from '@/lib/upload-kinds';

/**
 * Form for photo uploads (decisions A-34, A-35). It posts the photo to /api/admin/upload,
 * then opens the resulting page with a normal page load. If the upload cannot be confirmed,
 * the page reloads with an honest note: the item may or may not have been saved.
 */
export function UploadForm({
  kind,
  returnTo,
  className,
  children,
}: {
  kind: UploadKind;
  returnTo: string;
  className?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy || !form.reportValidity()) return;
    const data = new FormData(form);
    setBusy(true);
    const sep = returnTo.includes('?') ? '&' : '?';
    const withMessage = (kindOfMessage: 'notice' | 'error', text: string) =>
      `${returnTo}${sep}${kindOfMessage}=${encodeURIComponent(text)}`;
    let url: string;
    try {
      const res = await fetch(`/api/admin/upload?kind=${kind}`, {
        method: 'POST',
        body: data,
        credentials: 'same-origin',
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && body.url) url = body.url;
      else url = withMessage('error', body.error ?? `The upload failed (code ${res.status}). Please try again.`);
    } catch {
      url = withMessage(
        'error',
        'The upload could not be confirmed. Check the list below; if the item is not there, please try again.',
      );
    }
    window.location.assign(url);
  }

  return (
    <form onSubmit={onSubmit} className={className} aria-busy={busy}>
      <fieldset disabled={busy} className="contents">
        {children}
      </fieldset>
      {busy && (
        <p role="status" className="text-sm font-semibold text-navy-700">
          Uploading… please keep this page open.
        </p>
      )}
    </form>
  );
}
