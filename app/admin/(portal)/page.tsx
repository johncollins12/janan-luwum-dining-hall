import Link from 'next/link';
import { Flash, PageTitle, StatusBadge, type SP } from '@/components/admin-ui';
import { can, requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { CATEGORY_LABEL, FEEDBACK_CATEGORIES } from '@/lib/feedback-options';
import type { ContentVersion } from '@/lib/types';
import { refreshPublicSite } from '../actions';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const { db, profile } = await requireStaff();
  const r = profile.role;
  const { data: versions } = await db
    .from('content_versions')
    .select('id, section, status, published_at, updated_at')
    .in('status', ['draft', 'verified', 'published']);
  const v = (versions ?? []) as Pick<ContentVersion, 'id' | 'section' | 'status' | 'published_at' | 'updated_at'>[];

  let fb: { status: string; category: string; rating: number | null; created_at: string }[] = [];
  if (can.feedback(r)) {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data } = await db
      .from('feedback_submissions')
      .select('status, category, rating, created_at')
      .gte('created_at', since)
      .limit(5000);
    fb = data ?? [];
  }
  const { count: openFeedback } = can.feedback(r)
    ? await db
        .from('feedback_submissions')
        .select('id', { count: 'exact', head: true })
        .in('status', ['new', 'in_review'])
    : { count: null };
  const { count: pendingStaff } = can.staff(r)
    ? await db.from('staff_profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    : { count: null };
  const rated = fb.filter((f) => f.rating != null);
  const avg = rated.length ? rated.reduce((s, f) => s + (f.rating ?? 0), 0) / rated.length : null;

  const sections = [
    { key: 'menu', label: 'Weekly menu', href: '/admin/menu', show: can.editMenu(r) },
    { key: 'offerings', label: 'Meal plans and prices', href: '/admin/offerings', show: can.manageSensitive(r) },
    { key: 'contacts', label: 'Contacts and hours', href: '/admin/contacts', show: can.manageSensitive(r) },
    { key: 'products', label: 'Snacks & Drinks', href: '/admin/products', show: can.manageSensitive(r) },
  ] as const;

  return (
    <>
      <PageTitle title={`Welcome, ${profile.full_name}`}>
        {(r === 'administrator' || r === 'content_editor') && (
          <form action={refreshPublicSite}>
            <button className="btn-secondary" type="submit">
              Refresh public website
            </button>
          </form>
        )}
      </PageTitle>
      <div className="mb-6">
        <Flash searchParams={searchParams} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {sections
          .filter((s) => s.show)
          .map((s) => {
            const pub = v.find((x) => x.section === s.key && x.status === 'published');
            const open = v.find((x) => x.section === s.key && x.status !== 'published');
            return (
              <section key={s.key} className="card">
                <h2 className="font-bold">{s.label}</h2>
                <p className="mt-2 text-sm">
                  Published: {pub ? formatDateTime(pub.published_at) : 'not yet published'}
                </p>
                <p className="mt-1 text-sm">Open draft: {open ? <StatusBadge status={open.status} /> : 'none'}</p>
                <Link className="btn-quiet mt-3 px-0 text-plum-700" href={s.href}>
                  Manage
                </Link>
              </section>
            );
          })}
      </div>

      {can.feedback(r) && (
        <section className="card mt-6" aria-labelledby="fb-report">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="fb-report" className="text-lg font-bold">
              Feedback, last 30 days
            </h2>
            <Link href="/admin/feedback?status=open" className="font-semibold text-plum-700">
              {openFeedback ?? 0} awaiting attention
            </Link>
          </div>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-navy-500">Received</dt>
              <dd className="text-3xl font-extrabold">{fb.length}</dd>
            </div>
            <div>
              <dt className="text-sm text-navy-500">Average rating</dt>
              <dd className="text-3xl font-extrabold">{avg == null ? '—' : avg.toFixed(1)}</dd>
            </div>
            <div>
              <dt className="text-sm text-navy-500">Resolved</dt>
              <dd className="text-3xl font-extrabold">{fb.filter((f) => f.status === 'resolved').length}</dd>
            </div>
          </dl>
          <table className="mt-4 w-full text-sm">
            <caption className="sr-only">Feedback by topic</caption>
            <thead>
              <tr className="text-left text-navy-500">
                <th className="py-1">Topic</th>
                <th className="py-1 text-right">Count</th>
              </tr>
            </thead>
            <tbody>
              {FEEDBACK_CATEGORIES.map((c) => (
                <tr key={c} className="border-t border-line">
                  <td className="py-1.5">{CATEGORY_LABEL[c]}</td>
                  <td className="py-1.5 text-right">{fb.filter((f) => f.category === c).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {can.staff(r) && (pendingStaff ?? 0) > 0 && (
        <p className="card mt-6">
          <Link className="font-semibold text-plum-700" href="/admin/staff">
            {pendingStaff} staff account(s) awaiting activation
          </Link>
        </p>
      )}
    </>
  );
}
