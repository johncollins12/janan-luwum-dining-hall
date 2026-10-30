import { Flash, PageTitle, StatusBadge, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import type { Announcement } from '@/lib/types';
import { archiveAnnouncement, deleteAnnouncement, publishAnnouncement, saveAnnouncement } from '../../actions';

export const metadata = { title: 'Announcements' };

/** ISO instant -> value for <input type="datetime-local"> in Kampala time (UTC+3). */
function toLocal(iso: string | null) {
  if (!iso) return '';
  return new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 16);
}

function Fields({ a }: { a?: Announcement }) {
  const p = a?.id ?? 'new';
  return (
    <div className="grid gap-3">
      <div>
        <label className="field-label" htmlFor={`t-${p}`}>
          Title
        </label>
        <input id={`t-${p}`} name="title" defaultValue={a?.title} required maxLength={120} className="field-input" />
      </div>
      <div>
        <label className="field-label" htmlFor={`b-${p}`}>
          Text
        </label>
        <textarea
          id={`b-${p}`}
          name="body"
          defaultValue={a?.body}
          required
          maxLength={2000}
          rows={3}
          className="field-input"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor={`s-${p}`}>
            Show from (Kampala time)
          </label>
          <input
            id={`s-${p}`}
            name="starts_at"
            type="datetime-local"
            defaultValue={toLocal(a?.starts_at ?? null)}
            className="field-input"
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`e-${p}`}>
            Show until (optional)
          </label>
          <input
            id={`e-${p}`}
            name="ends_at"
            type="datetime-local"
            defaultValue={toLocal(a?.ends_at ?? null)}
            className="field-input"
          />
        </div>
      </div>
    </div>
  );
}

export default async function AnnouncementsAdmin({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { data } = await db.from('announcements').select('*').order('created_at', { ascending: false }).limit(50);
  const items = (data ?? []) as Announcement[];
  return (
    <>
      <PageTitle title="Announcements" />
      <div className="mb-6">
        <Flash searchParams={searchParams} />
      </div>
      <form action={saveAnnouncement} className="card grid gap-3">
        <h2 className="font-bold">New announcement</h2>
        <Fields />
        <div>
          <button className="btn-primary" type="submit">
            Save as draft
          </button>
        </div>
      </form>
      <ul className="mt-6 grid gap-4">
        {items.map((a) => (
          <li key={a.id} className="card">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge status={a.status} />
              <span className="text-sm text-navy-500">
                from {formatDateTime(a.starts_at)}
                {a.ends_at ? ` until ${formatDateTime(a.ends_at)}` : ''}
              </span>
            </div>
            {a.status === 'archived' ? (
              <>
                <p className="font-bold">{a.title}</p>
                <p className="mt-1 whitespace-pre-line text-sm">{a.body}</p>
              </>
            ) : (
              <form action={saveAnnouncement} className="grid gap-3">
                <input type="hidden" name="id" value={a.id} />
                <Fields a={a} />
                <div>
                  <button className="btn-secondary" type="submit">
                    Save changes
                  </button>
                </div>
              </form>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {a.status === 'draft' && (
                <form action={publishAnnouncement}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn-primary" type="submit">
                    Publish
                  </button>
                </form>
              )}
              {a.status !== 'archived' && (
                <form action={archiveAnnouncement}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn-secondary" type="submit">
                    Archive
                  </button>
                </form>
              )}
              {a.status === 'draft' && (
                <form action={deleteAnnouncement}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn-danger" type="submit">
                    Delete draft
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
        {items.length === 0 && <li className="text-navy-500">No announcements yet.</li>}
      </ul>
    </>
  );
}
