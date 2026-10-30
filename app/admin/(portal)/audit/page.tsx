import { PageTitle, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';

export const metadata = { title: 'Audit log' };

const TABLES = [
  'staff_profiles',
  'content_versions',
  'offering_entries',
  'contact_entries',
  'announcements',
  'feedback_submissions',
];

export default async function AuditLog({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator']);
  const sp = await searchParams;
  const table = TABLES.includes(String(sp.table)) ? String(sp.table) : '';
  let q = db
    .from('audit_log')
    .select('id, occurred_at, table_name, record_key, action, actor_id, actor_role, changed_columns')
    .order('id', { ascending: false })
    .limit(200);
  if (table) q = q.eq('table_name', table);
  const [{ data }, { data: staff }] = await Promise.all([q, db.from('staff_profiles').select('id, full_name')]);
  const names = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  return (
    <>
      <PageTitle title="Audit log" />
      <p className="mb-4 text-sm text-navy-700">
        Append-only record of sensitive changes. Feedback entries record who changed what, never the message or contact
        details. A blank person means the change came from outside the portal and should be checked.
      </p>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <label className="field-label" htmlFor="table">
            Area
          </label>
          <select id="table" name="table" defaultValue={table} className="field-input">
            <option value="">All</option>
            {TABLES.map((t) => (
              <option key={t} value={t}>
                {t.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>
        <button className="btn-secondary" type="submit">
          Filter
        </button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Most recent 200 audit entries</caption>
          <thead className="bg-plum-50 text-left">
            <tr>
              <th className="p-2">When</th>
              <th className="p-2">Area</th>
              <th className="p-2">Action</th>
              <th className="p-2">Changed</th>
              <th className="p-2">By</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id} className="border-t border-line align-top">
                <td className="p-2 whitespace-nowrap">{formatDateTime(a.occurred_at)}</td>
                <td className="p-2">{a.table_name.replace('_', ' ')}</td>
                <td className="p-2">{a.action}</td>
                <td className="p-2">{(a.changed_columns ?? []).join(', ') || '—'}</td>
                <td className="p-2">
                  {a.actor_id ? (
                    (names.get(a.actor_id) ?? a.actor_id)
                  ) : (
                    <span className="text-red-800">outside portal ({a.actor_role})</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
