import Link from 'next/link';
import { Flash, PageTitle, StatusBadge, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { CATEGORY_LABEL, FEEDBACK_CATEGORIES } from '@/lib/feedback-options';

export const metadata = { title: 'Feedback' };

const STATUSES = ['open', 'new', 'in_review', 'resolved', 'archived', 'all'] as const;

export default async function FeedbackInbox({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator', 'feedback_reviewer']);
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(String(sp.status)) ? String(sp.status) : 'open';
  const category = (FEEDBACK_CATEGORIES as readonly string[]).includes(String(sp.category)) ? String(sp.category) : '';
  let q = db
    .from('feedback_submissions')
    .select('id, category, message, rating, status, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (status === 'open') q = q.in('status', ['new', 'in_review']);
  else if (status !== 'all') q = q.eq('status', status);
  if (category) q = q.eq('category', category);
  const { data, error } = await q;
  return (
    <>
      <PageTitle title="Feedback inbox" />
      <div className="mb-4">
        <Flash searchParams={searchParams} />
      </div>
      <form method="get" className="card mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="field-label" htmlFor="status">
            Status
          </label>
          <select id="status" name="status" defaultValue={status} className="field-input">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'open' ? 'Open (new + in review)' : s.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="category">
            Topic
          </label>
          <select id="category" name="category" defaultValue={category} className="field-input">
            <option value="">All topics</option>
            {FEEDBACK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </div>
        <button className="btn-secondary" type="submit">
          Filter
        </button>
      </form>
      {error && <p className="text-red-800">Feedback could not be loaded. Please try again.</p>}
      <ul className="grid gap-3">
        {(data ?? []).map((f) => (
          <li key={f.id}>
            <Link href={`/admin/feedback/${f.id}`} className="card block no-underline hover:border-plum-700">
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge status={f.status} />
                <span className="font-semibold">{CATEGORY_LABEL[f.category as keyof typeof CATEGORY_LABEL]}</span>
                <span className="text-navy-500">{formatDateTime(f.created_at)}</span>
                {f.rating && <span>· {f.rating}/5</span>}
              </span>
              <span className="mt-2 line-clamp-2 block text-navy-900">{f.message}</span>
            </Link>
          </li>
        ))}
        {data && data.length === 0 && <li className="text-navy-500">No feedback matches these filters.</li>}
      </ul>
    </>
  );
}
