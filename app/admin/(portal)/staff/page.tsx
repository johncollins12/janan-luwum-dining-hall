import { Flash, PageTitle, StatusBadge, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { ROLE_LABEL, type StaffRole, type StaffStatus } from '@/lib/types';
import { activateStaff, deactivateStaff, setStaffRole } from '../../actions';

export const metadata = { title: 'Staff' };

function RoleSelect({ id, value }: { id: string; value?: StaffRole }) {
  return (
    <select id={id} name="role" defaultValue={value ?? 'content_editor'} className="field-input">
      {Object.entries(ROLE_LABEL).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
}

export default async function StaffAdmin({ searchParams }: { searchParams: SP }) {
  const { db, user } = await requireStaff(['administrator']);
  const { data } = await db
    .from('staff_profiles')
    .select('id, full_name, role, status, deactivated_at, created_at')
    .order('created_at');
  const staff = (data ?? []) as {
    id: string;
    full_name: string;
    role: StaffRole;
    status: StaffStatus;
    deactivated_at: string | null;
    created_at: string;
  }[];
  return (
    <>
      <PageTitle title="Staff accounts" />
      <div className="mb-4 grid gap-3">
        <Flash searchParams={searchParams} />
        <p className="text-sm text-navy-700">
          New staff are invited from the Supabase dashboard by the account owner; they then appear here as pending.
          Deactivation cannot be undone in the portal (decision A-9), and the last active Administrator cannot be
          removed.
        </p>
      </div>
      <ul className="grid gap-3">
        {staff.map((s) => (
          <li key={s.id} className="card">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{s.full_name}</span>
              <StatusBadge status={s.status} />
              {s.status === 'active' && <span className="text-sm">{ROLE_LABEL[s.role]}</span>}
              {s.id === user.id && <span className="text-sm text-navy-500">(you)</span>}
            </p>
            <p className="text-sm text-navy-500">
              Added {formatDateTime(s.created_at)}
              {s.deactivated_at ? ` · deactivated ${formatDateTime(s.deactivated_at)}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-4">
              {s.status === 'pending' && (
                <form action={activateStaff} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <div>
                    <label className="field-label" htmlFor={`a-${s.id}`}>
                      Role
                    </label>
                    <RoleSelect id={`a-${s.id}`} />
                  </div>
                  <button className="btn-primary" type="submit">
                    Activate
                  </button>
                </form>
              )}
              {s.status === 'active' && (
                <form action={setStaffRole} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <div>
                    <label className="field-label" htmlFor={`r-${s.id}`}>
                      Role
                    </label>
                    <RoleSelect id={`r-${s.id}`} value={s.role} />
                  </div>
                  <button className="btn-secondary" type="submit">
                    Change role
                  </button>
                </form>
              )}
              {s.status !== 'deactivated' && (
                <form action={deactivateStaff} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="confirm" required /> Confirm deactivation
                  </label>
                  <button className="btn-danger" type="submit">
                    Deactivate
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
