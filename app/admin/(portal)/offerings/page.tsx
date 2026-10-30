import { Flash, PageTitle, type SP } from '@/components/admin-ui';
import { VersionsPanel } from '@/components/versions-panel';
import { requireStaff } from '@/lib/auth';
import { formatUgx } from '@/lib/format';
import type { ContentVersion, OfferingEntry } from '@/lib/types';
import { deleteOffering, saveOffering } from '../../actions';

export const metadata = { title: 'Meal plans' };

const KINDS = {
  semester_plan: 'Semester plan',
  walk_in: 'Walk-in',
  snacks: 'Snacks and drinks',
  takeaway: 'Take-away',
} as const;

function OfferingFields({ o }: { o?: OfferingEntry }) {
  const p = o?.id ?? 'new';
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label className="field-label" htmlFor={`code-${p}`}>
          Code
        </label>
        <input
          id={`code-${p}`}
          name="code"
          defaultValue={o?.code}
          required
          pattern="[A-Za-z0-9-]{2,20}"
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`kind-${p}`}>
          Type
        </label>
        <select id={`kind-${p}`} name="kind" defaultValue={o?.kind ?? 'semester_plan'} className="field-input">
          {Object.entries(KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor={`dev-${p}`}>
          Internal label
        </label>
        <input
          id={`dev-${p}`}
          name="dev_label"
          defaultValue={o?.dev_label}
          required
          maxLength={60}
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`pub-${p}`}>
          Public name
        </label>
        <input
          id={`pub-${p}`}
          name="public_name"
          defaultValue={o?.public_name ?? ''}
          maxLength={60}
          className="field-input"
          placeholder="Awaiting approval"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`price-${p}`}>
          Price (UGX)
        </label>
        <input
          id={`price-${p}`}
          name="price_ugx"
          inputMode="numeric"
          defaultValue={o?.price_ugx ?? ''}
          className="field-input"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`basis-${p}`}>
          Price basis
        </label>
        <select id={`basis-${p}`} name="price_basis" defaultValue={o?.price_basis ?? ''} className="field-input">
          <option value="">No price</option>
          <option value="per_semester">Per semester</option>
          <option value="per_meal">Per meal</option>
        </select>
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
          defaultValue={o?.sort_order ?? 0}
          className="field-input"
        />
      </div>
      <label className="flex items-center gap-2 self-end pb-3">
        <input type="checkbox" name="show_publicly" defaultChecked={o?.show_publicly} className="size-5" /> Show on
        website
      </label>
      <div className="sm:col-span-2 lg:col-span-4">
        <label className="field-label" htmlFor={`inc-${p}`}>
          What is included (wording as approved)
        </label>
        <input
          id={`inc-${p}`}
          name="inclusions_text"
          defaultValue={o?.inclusions_text}
          required
          maxLength={200}
          className="field-input"
        />
      </div>
    </div>
  );
}

export default async function OfferingsAdmin({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator']);
  const { data: versions } = await db
    .from('content_versions')
    .select('*')
    .eq('section', 'offerings')
    .order('created_at', { ascending: false })
    .limit(30);
  const vs = (versions ?? []) as ContentVersion[];
  const open = vs.find((v) => v.status === 'draft' || v.status === 'verified');
  const shown = open ?? vs.find((v) => v.status === 'published');
  const { data } = shown
    ? await db.from('offering_entries').select('*').eq('version_id', shown.id).order('sort_order')
    : { data: [] };
  const entries = (data ?? []) as OfferingEntry[];
  const editable = open?.status === 'draft';
  return (
    <>
      <PageTitle title="Meal plans and prices" />
      <div className="mb-6 grid gap-3">
        <Flash searchParams={searchParams} />
        <p className="text-sm text-navy-700">
          Prices and public plan names reach the website only after an Administrator verifies them with management and
          publishes. Any change after verification needs verifying again.
        </p>
      </div>
      <VersionsPanel section="offerings" versions={vs} isAdmin needsVerification />
      <section className="mt-6" aria-labelledby="entries">
        <h2 id="entries" className="text-lg font-bold">
          {editable ? 'Edit draft' : shown ? 'Current entries (read-only)' : 'No entries yet'}
        </h2>
        <div className="mt-3 grid gap-4">
          {entries.map((o) =>
            editable ? (
              <div key={o.id} className="card">
                <form action={saveOffering} className="grid gap-3">
                  <input type="hidden" name="id" value={o.id} />
                  <OfferingFields o={o} />
                  <div>
                    <button className="btn-primary" type="submit">
                      Save
                    </button>
                  </div>
                </form>
                <form action={deleteOffering} className="mt-2">
                  <input type="hidden" name="id" value={o.id} />
                  <button className="btn-danger" type="submit">
                    Remove {o.code}
                  </button>
                </form>
              </div>
            ) : (
              <div key={o.id} className="card text-sm">
                <p className="font-bold">
                  {o.public_name ?? <em>No public name</em>}{' '}
                  <span className="font-normal text-navy-500">
                    ({o.code} · {KINDS[o.kind]})
                  </span>
                </p>
                <p>{o.inclusions_text}</p>
                <p>
                  {o.price_ugx != null ? formatUgx(o.price_ugx) : 'No price'} ·{' '}
                  {o.show_publicly ? 'shown on website' : 'hidden'}
                </p>
              </div>
            ),
          )}
        </div>
        {editable && (
          <form action={saveOffering} className="card mt-4 grid gap-3">
            <h3 className="font-bold">Add an offering</h3>
            <input type="hidden" name="version_id" value={open!.id} />
            <OfferingFields />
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
