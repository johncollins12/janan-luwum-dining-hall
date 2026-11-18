'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * Safety net for the staff portal (A-31): an unexpected failure shows a clear message and a
 * way back, instead of a blank "Application error" page. Details stay in the browser console.
 */
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="card max-w-xl">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="mt-2">
        That action could not be completed. Nothing was saved. If you were uploading a photo, try a smaller one or take
        a screenshot of it and upload that instead.
      </p>
      {error.digest && <p className="mt-2 text-sm text-navy-500">Reference: {error.digest}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => reset()}>
          Try again
        </button>
        <Link href="/admin" className="btn-secondary no-underline">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
