import { Flash, PageTitle, type SP } from '@/components/admin-ui';
import { requireStaff } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/types';
import { NewPasswordFields } from '@/components/new-password-fields';
import { changePassword, updateOwnName } from '../../actions';

export const metadata = { title: 'My account' };

export default async function Account({ searchParams }: { searchParams: SP }) {
  const { profile, user } = await requireStaff();
  return (
    <>
      <PageTitle title="My account" />
      <div className="mb-4">
        <Flash searchParams={searchParams} />
      </div>
      <div className="card max-w-xl">
        <p className="text-sm text-navy-500">
          Signed in as {user.email} · {ROLE_LABEL[profile.role]}
        </p>
        <form action={updateOwnName} className="mt-4 grid gap-3">
          <div>
            <label className="field-label" htmlFor="full_name">
              Your name
            </label>
            <input
              id="full_name"
              name="full_name"
              defaultValue={profile.full_name}
              required
              maxLength={100}
              className="field-input"
            />
          </div>
          <div>
            <button className="btn-primary" type="submit">
              Save
            </button>
          </div>
        </form>
        <p className="mt-4 text-sm text-navy-500">Roles can only be changed by an Administrator.</p>
      </div>
      <form action={changePassword} className="card mt-6 grid max-w-xl gap-4">
        <h2 className="text-lg font-bold">Change password</h2>
        <div>
          <label htmlFor="current" className="field-label">
            Current password
          </label>
          <input
            id="current"
            name="current"
            type="password"
            autoComplete="current-password"
            required
            className="field-input"
          />
        </div>
        <NewPasswordFields idPrefix="new-" />
        <div>
          <button className="btn-primary" type="submit">
            Change password
          </button>
        </div>
      </form>
    </>
  );
}
