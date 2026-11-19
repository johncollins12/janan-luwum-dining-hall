'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { runUpload, type UploadKind } from '@/app/admin/upload-actions';

/**
 * Form for photo uploads (decision A-34). It sends the photo, then opens the resulting page
 * with a normal page load instead of relying on a streamed reply. If the reply is lost, the
 * page still reloads with a note to check the list, because the upload may have been saved.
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
    let url: string;
    try {
      url = (await runUpload(kind, data)).url;
    } catch {
      const sep = returnTo.includes('?') ? '&' : '?';
      url = `${returnTo}${sep}notice=${encodeURIComponent(
        'The upload finished, but the page could not confirm it. Check the list below before uploading again.',
      )}`;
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
