import { StatusBadge } from '@/components/admin-ui';
import { formatDateTime } from '@/lib/format';
import type { ContentVersion, Section } from '@/lib/types';
import { createDraft, discardDraft, publishVersion, reopenVersion, verifyVersion } from '@/app/admin/actions';

/** Shared lifecycle controls: draft -> (verify) -> publish, plus restore from history. */
export function VersionsPanel({
  section,
  versions,
  isAdmin,
  needsVerification,
  previewHref,
}: {
  section: Section;
  versions: ContentVersion[];
  isAdmin: boolean;
  needsVerification: boolean;
  previewHref?: string;
}) {
  const open = versions.find((v) => v.status === 'draft' || v.status === 'verified');
  const published = versions.find((v) => v.status === 'published');
  const history = versions.filter((v) => v.status === 'archived').slice(0, 8);
  return (
    <section className="card" aria-labelledby={`${section}-versions`}>
      <h2 id={`${section}-versions`} className="text-lg font-bold">
        Versions
      </h2>
      <p className="mt-1 text-sm">
        Live on the website:{' '}
        {published ? <>published {formatDateTime(published.published_at)}</> : <strong>nothing published yet</strong>}
      </p>

      {open ? (
        <div className="mt-4 rounded-xl border border-line p-4">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            Open draft <StatusBadge status={open.status} />
          </p>
          {open.status === 'verified' && (
            <p className="mt-1 text-sm">Verified {formatDateTime(open.verified_at)}. It is read-only until reopened.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {previewHref && (
              <a className="btn-secondary no-underline" href={`${previewHref}/${open.id}`}>
                Preview
              </a>
            )}
            {needsVerification && open.status === 'draft' && isAdmin && (
              <form action={verifyVersion} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={open.id} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="confirm" required /> I have checked every detail with management
                </label>
                <button className="btn-primary" type="submit">
                  Verify
                </button>
              </form>
            )}
            {needsVerification && open.status === 'verified' && isAdmin && (
              <form action={reopenVersion}>
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={open.id} />
                <button className="btn-secondary" type="submit">
                  Reopen for editing
                </button>
              </form>
            )}
            {(!needsVerification || open.status === 'verified') && (
              <form action={publishVersion}>
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={open.id} />
                <button className="btn-primary" type="submit">
                  Publish to website
                </button>
              </form>
            )}
            {open.status === 'draft' && (
              <form action={discardDraft}>
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={open.id} />
                <button className="btn-danger" type="submit">
                  Discard draft
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <form action={createDraft} className="mt-4">
          <input type="hidden" name="section" value={section} />
          <button className="btn-primary" type="submit">
            {published ? 'Start editing (copy of live version)' : 'Start a new draft'}
          </button>
        </form>
      )}

      {history.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Earlier versions ({history.length})</summary>
          <ul className="mt-2 grid gap-2">
            {history.map((h) => (
              <li
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm"
              >
                <span>
                  Published {formatDateTime(h.published_at)}, replaced {formatDateTime(h.archived_at)}
                </span>
                {!open && (
                  <form action={createDraft}>
                    <input type="hidden" name="section" value={section} />
                    <input type="hidden" name="source" value={h.id} />
                    <button className="btn-quiet" type="submit">
                      Restore as new draft
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
