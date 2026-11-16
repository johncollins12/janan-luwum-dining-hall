import { Flash, PageTitle, type SP } from '@/components/admin-ui';
import { Photo } from '@/components/photo';
import { VersionsPanel } from '@/components/versions-panel';
import { requireStaff } from '@/lib/auth';
import { toProduct } from '@/lib/data/public';
import { formatUgx } from '@/lib/format';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABEL,
  type ContentVersion,
  type ProductCategory,
  type ProductEntry,
} from '@/lib/types';
import { addProduct, deleteProduct, updateProduct } from '../../actions';

export const metadata = { title: 'Snacks & Drinks' };

function ProductFields({ p }: { p?: ProductEntry }) {
  const k = p?.id ?? 'new';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="field-label" htmlFor={`cat-${k}`}>
          Section
        </label>
        <select id={`cat-${k}`} name="category" defaultValue={p?.category ?? 'snacks'} className="field-input">
          {PRODUCT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {PRODUCT_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor={`name-${k}`}>
          Product name
        </label>
        <input
          id={`name-${k}`}
          name="name"
          defaultValue={p?.name}
          required
          minLength={2}
          maxLength={80}
          className="field-input"
          placeholder="e.g. Mineral water 500ml"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`price-${k}`}>
          Price (UGX)
        </label>
        <input
          id={`price-${k}`}
          name="price_ugx"
          inputMode="numeric"
          defaultValue={p?.price_ugx}
          required
          className="field-input"
          placeholder="e.g. 1500"
        />
      </div>
      <div>
        <label className="field-label" htmlFor={`ord-${k}`}>
          Order within its section
        </label>
        <input
          id={`ord-${k}`}
          name="sort_order"
          type="number"
          min={0}
          max={999}
          defaultValue={p?.sort_order ?? 0}
          className="field-input"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="field-label" htmlFor={`photo-${k}`}>
          {p ? 'Replace photo (optional)' : 'Photo'} (JPEG, PNG or WebP, up to 4 MB; shown in landscape)
        </label>
        <input
          id={`photo-${k}`}
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required={!p}
          className="text-sm"
        />
      </div>
    </div>
  );
}

export default async function ProductsAdmin({ searchParams }: { searchParams: SP }) {
  const { db } = await requireStaff(['administrator']);
  const { data: versions } = await db
    .from('content_versions')
    .select('*')
    .eq('section', 'products')
    .order('created_at', { ascending: false })
    .limit(30);
  const vs = (versions ?? []) as ContentVersion[];
  const open = vs.find((v) => v.status === 'draft' || v.status === 'verified');
  const shown = open ?? vs.find((v) => v.status === 'published');
  const { data } = shown
    ? await db.from('product_entries').select('*').eq('version_id', shown.id).order('sort_order').order('name')
    : { data: [] };
  const products = (data ?? []).map(toProduct);
  const editable = open?.status === 'draft';
  const byCategory = (c: ProductCategory) => products.filter((p) => p.category === c);

  return (
    <>
      <PageTitle title="Snacks & Drinks" />
      <div className="mb-6 grid gap-3">
        <Flash searchParams={searchParams} />
        <p className="text-sm text-navy-700">
          Products and prices reach the website only after an Administrator verifies them with management and publishes.
          Any change after verification needs verifying again.
        </p>
      </div>
      <VersionsPanel section="products" versions={vs} isAdmin needsVerification />

      <section className="mt-6" aria-labelledby="products-heading">
        <h2 id="products-heading" className="text-lg font-bold">
          {editable ? 'Edit draft' : shown ? 'Current products (read-only)' : 'No products yet'}
        </h2>
        {PRODUCT_CATEGORIES.map((c) => {
          const list = byCategory(c);
          if (!list.length && !editable) return null;
          return (
            <div key={c} className="mt-4">
              <h3 className="font-bold">
                {PRODUCT_CATEGORY_LABEL[c]} <span className="font-normal text-navy-500">({list.length})</span>
              </h3>
              <ul className="mt-2 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((p) => (
                  <li key={p.id} className="card">
                    <Photo
                      {...p}
                      alt={p.name}
                      sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                      className="aspect-[4/3]"
                    />
                    {editable ? (
                      <>
                        <form action={updateProduct} className="mt-3 grid gap-3">
                          <input type="hidden" name="id" value={p.id} />
                          <ProductFields p={p} />
                          <div>
                            <button className="btn-secondary" type="submit">
                              Save {p.name}
                            </button>
                          </div>
                        </form>
                        <form action={deleteProduct} className="mt-2">
                          <input type="hidden" name="id" value={p.id} />
                          <button className="btn-danger" type="submit">
                            Remove {p.name}
                          </button>
                        </form>
                      </>
                    ) : (
                      <p className="mt-2">
                        <span className="font-semibold">{p.name}</span> · {formatUgx(p.price_ugx)}
                      </p>
                    )}
                  </li>
                ))}
                {list.length === 0 && <li className="text-sm text-navy-500">No products in this section yet.</li>}
              </ul>
            </div>
          );
        })}
        {editable && (
          <form action={addProduct} className="card mt-6 grid gap-3">
            <h3 className="font-bold">Add a product</h3>
            <input type="hidden" name="version_id" value={open!.id} />
            <ProductFields />
            <div>
              <button className="btn-primary" type="submit">
                Add product
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
