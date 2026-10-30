import { Flash, PageTitle, type SP } from '@/components/admin-ui';
import { VersionsPanel } from '@/components/versions-panel';
import { requireStaff } from '@/lib/auth';
import { MEAL_LABEL, type ContactEntry, type ContentVersion } from '@/lib/types';
import { deleteContact, saveContact } from '../../actions';

export const metadata = { title: 'Contacts' };

const KINDS = {
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  email: 'Email',
  location: 'Location',
  opening_hours: 'Opening hours',
  service_hours: 'Meal service hours',
  bank_account: 'Bank account',
} as const;

function ContactFields({ c }: { c?: ContactEntry }) {
  const p = c?.id ?? 'new';
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label className="field-label" htmlFor={`kind-${p}`}>
          Type
        </label>
        <select id={`kind-${p}`} name="kind" defaultValue={c?.kind ?? 'phone'} className="field-input">
          {Object.entries(KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor={`meal-${p}`}>
          Meal (service hours only)
        </label>
        <select id={`meal-${p}`} name="meal_period" defaultValue={c?.meal_period ?? ''} className="field-input">
          <option value="">—</option>
          {Object.entries(MEAL_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor={`label-${p}`}>
          Label
        </label>
        <input id={`label-${p}`} name="label" defaultValue={c?.label} required maxLength={60} className="field-input" />
      </div>
      <div>
        <label className="field-label" htmlFor={`value-${p}`}>
          Value
        </label>
        <input
          id={`value-${p}`}
          name="value"
          defaultValue={c?.value}
          required
          maxLength={200}
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`acct-${p}`}>
          Account name (bank only)
        </label>
        <input
          id={`acct-${p}`}
          name="account_name"
          defaultValue={c?.account_name ?? ''}
          maxLength={100}
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`bank-${p}`}>
          Bank name (bank only)
        </label>
        <input
          id={`bank-${p}`}
          name="bank_name"
          defaultValue={c?.bank_name ?? ''}
          maxLength={60}
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`sort-${p}`}>
          Order
        </label>
        <input
          id={`sort-${p}`}
          name="sort_order"
          type="number"
          min={0}
          max={999}
          defaultValue={c?.sort_order ?? 0}
          className="field-input"
        />
      </div>
      <label className="flex items-center gap-2 self-end pb-3">
        <input type="checkbox" name="show_publicly" defaultChecked={c?.show_publicly} className="size-5" /> Show on
        website
      </label>
    </div>
  );
}

export default async function ContactsAdmin({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator']);
  const { data: versions } = await db
    .from('content_versions')
    .select('*')
    .eq('section', 'contacts')
    .order('created_at', { ascending: false })
    .limit(30);
  const vs = (versions ?? []) as ContentVersion[];
  const open = vs.find((v) => v.status === 'draft' || v.status === 'verified');
  const shown = open ?? vs.find((v) => v.status === 'published');
  const { data } = shown
    ? await db.from('contact_entries').select('*').eq('version_id', shown.id).order('sort_order')
    : { data: [] };
  const entries = (data ?? []) as ContactEntry[];
  const editable = open?.status === 'draft';
  return (
    <>
      <PageTitle title="Contacts, hours and bank details" />
      <div className="mb-6 grid gap-3">
        <Flash searchParams={searchParams} />
        <p className="text-sm text-navy-700">
          Phone numbers, hours and bank accounts must be confirmed with management, verified, then published. Do not
          mark a bank account “Show on website” until management has decided to publish payment details.
        </p>
      </div>
      <VersionsPanel section="contacts" versions={vs} isAdmin needsVerification />
      <section className="mt-6" aria-labelledby="entries">
        <h2 id="entries" className="text-lg font-bold">
          {editable ? 'Edit draft' : shown ? 'Current entries (read-only)' : 'No entries yet'}
        </h2>
        <div className="mt-3 grid gap-4">
          {entries.map((c) =>
            editable ? (
              <div key={c.id} className="card">
                <form action={saveContact} className="grid gap-3">
                  <input type="hidden" name="id" value={c.id} />
                  <ContactFields c={c} />
                  <div>
                    <button className="btn-primary" type="submit">
                      Save
                    </button>
                  </div>
                </form>
                <form action={deleteContact} className="mt-2">
                  <input type="hidden" name="id" value={c.id} />
                  <button className="btn-danger" type="submit">
                    Remove {c.label}
                  </button>
                </form>
              </div>
            ) : (
              <div key={c.id} className="card text-sm">
                <p className="font-bold">
                  {c.label} <span className="font-normal text-navy-500">({KINDS[c.kind]})</span>
                </p>
                <p>
                  {c.value}
                  {c.bank_name ? ` · ${c.bank_name}` : ''}
                  {c.account_name ? ` · ${c.account_name}` : ''}
                </p>
                <p>{c.show_publicly ? 'shown on website' : 'hidden'}</p>
              </div>
            ),
          )}
        </div>
        {editable && (
          <form action={saveContact} className="card mt-4 grid gap-3">
            <h3 className="font-bold">Add a contact detail</h3>
            <input type="hidden" name="version_id" value={open!.id} />
            <ContactFields />
            <div>
              <button className="btn-primary" type="submit">
                Add
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
