'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * Safety net for the staff portal (A-31, A-33): an unexpected failure shows a clear message,
 * a way back, and the technical details staff can send to the developer. Browser-side errors
 * carry their real message; server errors carry only a reference code (Next.js hides details).
 */
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const details = [
    error.digest ? `Reference: ${error.digest}` : 'Reference: none (error happened in the browser)',
    `${error.name}: ${error.message}`.slice(0, 600),
    typeof window !== 'undefined' ? `Page: ${window.location.pathname}` : '',
    typeof navigator !== 'undefined' ? `Browser: ${navigator.userAgent}`.slice(0, 300) : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <div role="alert" className="card max-w-xl">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="mt-2">
        The page could not be shown. Your last change may already have been saved, so reload the page and check the list
        before trying again.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => window.location.assign(window.location.pathname)}>
          Reload page
        </button>
        <button type="button" className="btn-secondary" onClick={() => reset()}>
          Try again
        </button>
        <Link href="/admin" className="btn-quiet no-underline">
          Back to dashboard
        </Link>
      </div>
      <details className="mt-4" open>
        <summary className="cursor-pointer text-sm font-semibold">
          Technical details (send these to the developer)
        </summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-plum-50 p-3 text-xs whitespace-pre-wrap">{details}</pre>
      </details>
    </div>
  );
}
