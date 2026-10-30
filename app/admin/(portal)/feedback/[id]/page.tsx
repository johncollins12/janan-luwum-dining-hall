import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Flash, StatusBadge, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { CATEGORY_LABEL, GROUP_LABEL } from '@/lib/feedback-options';
import { deleteFeedback, updateFeedback } from '../../../actions';

export const metadata = { title: 'Feedback detail' };

export default async function FeedbackDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SP;
}) {
  const { id } = await params;
  const { db, profile } = await requireStaff(['administrator', 'feedback_reviewer']);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: f } = await db.from('feedback_submissions').select('*').eq('id', id).maybeSingle();
  if (!f) notFound();
  return (
    <>
      <Link href="/admin/feedback" className="font-semibold text-plum-700">
        ← Back to inbox
      </Link>
      <div className="my-4">
        <Flash searchParams={searchParams} />
      </div>
      <article className="card">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge status={f.status} />
          <span className="font-semibold">{CATEGORY_LABEL[f.category as keyof typeof CATEGORY_LABEL]}</span>
          <span className="text-navy-500">{formatDateTime(f.created_at)}</span>
        </p>
        <p className="mt-4 whitespace-pre-line text-lg">{f.message}</p>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-navy-500">Rating</dt>
            <dd>{f.rating ? `${f.rating} out of 5` : 'Not given'}</dd>
          </div>
          <div>
            <dt className="text-navy-500">Customer</dt>
            <dd>{f.customer_group ? GROUP_LABEL[f.customer_group as keyof typeof GROUP_LABEL] : 'Not given'}</dd>
          </div>
          <div>
            <dt className="text-navy-500">Name</dt>
            <dd>{f.name ?? 'Not given'}</dd>
          </div>
          <div>
            <dt className="text-navy-500">Contact</dt>
            <dd>{f.contact ? `${f.contact} (may be contacted)` : 'Not given'}</dd>
          </div>
        </dl>
      </article>
      <form action={updateFeedback} className="card mt-4 grid gap-3">
        <h2 className="font-bold">Review</h2>
        <input type="hidden" name="id" value={f.id} />
        <div>
          <label className="field-label" htmlFor="status">
            Status
          </label>
          <select id="status" name="status" defaultValue={f.status} className="field-input">
            <option value="new">New</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="note">
            Internal note (staff only)
          </label>
          <textarea
            id="note"
            name="internal_note"
            defaultValue={f.internal_note ?? ''}
            maxLength={2000}
            rows={4}
            className="field-input"
          />
        </div>
        <div>
          <button className="btn-primary" type="submit">
            Save review
          </button>
        </div>
      </form>
      {profile.role === 'administrator' && (
        <form action={deleteFeedback} className="card mt-4 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={f.id} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required /> Delete permanently (for example, on request or after the
            retention period)
          </label>
          <button className="btn-danger" type="submit">
            Delete
          </button>
        </form>
      )}
    </>
  );
}
