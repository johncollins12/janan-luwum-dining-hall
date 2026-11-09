import Link from 'next/link';
import { Flash, PageTitle, type SP } from '@/components/admin-ui';
import { VersionsPanel } from '@/components/versions-panel';
import { requireStaff } from '@/lib/auth';
import { Photo } from '@/components/photo';
import { toMealPhoto } from '@/lib/data/public';
import {
  DAYS,
  DAY_SHORT,
  MEAL_LABEL,
  MEAL_PERIODS,
  type ContentVersion,
  type MealPhoto,
  type MenuEntry,
} from '@/lib/types';
import {
  addMenuEntry,
  deleteMenuEntry,
  moveMenuEntry,
  removeMealPhoto,
  updateMenuEntry,
  uploadMealPhoto,
} from '../../actions';

export const metadata = { title: 'Menu' };

export default async function MenuAdmin({ searchParams }: { searchParams: SP }) {
  const { db, profile } = await requireStaff(['administrator', 'content_editor']);
  const sp = await searchParams;
  const day = Math.min(6, Math.max(0, Number(typeof sp.day === 'string' ? sp.day : 0) || 0));
  const { data: versions } = await db
    .from('content_versions')
    .select('*')
    .eq('section', 'menu')
    .order('created_at', { ascending: false })
    .limit(30);
  const vs = (versions ?? []) as ContentVersion[];
  const open = vs.find((v) => v.status === 'draft');
  let entries: MenuEntry[] = [];
  let photos: MealPhoto[] = [];
  if (open) {
    const { data } = await db.from('menu_entries').select('*').eq('version_id', open.id).order('position');
    entries = (data ?? []) as MenuEntry[];
    const { data: ph } = await db.from('menu_meal_photos').select('*').eq('version_id', open.id);
    photos = (ph ?? []).map(toMealPhoto);
  }
  const isAdmin = profile.role === 'administrator';
  const confirmCount = entries.filter((e) => e.note?.startsWith('CONFIRM:')).length;
  return (
    <>
      <PageTitle title="Weekly menu" />
      <div className="mb-6">
        <Flash searchParams={searchParams} />
      </div>
      <VersionsPanel
        section="menu"
        versions={vs}
        isAdmin={profile.role === 'administrator'}
        needsVerification={false}
        previewHref="/admin/menu/preview"
      />

      {open && (
        <section className="mt-6" aria-labelledby="editor">
          <h2 id="editor" className="text-lg font-bold">
            Edit draft
          </h2>
          {confirmCount > 0 && (
            <p className="mt-2 rounded-lg bg-sun-300/40 p-3 text-sm">
              {confirmCount} item(s) have a note starting “CONFIRM:”. These are questions for management from the source
              menu. Edit or remove the note once answered; the draft cannot be published until none remain.
            </p>
          )}
          <nav aria-label="Day" className="mt-3 flex gap-2 overflow-x-auto">
            {DAYS.map((d, i) => (
              <Link
                key={d}
                href={`/admin/menu?day=${i}`}
                aria-current={i === day ? 'page' : undefined}
                className="btn shrink-0 border border-line bg-white text-navy-900 no-underline aria-[current=page]:bg-plum-700 aria-[current=page]:text-white"
              >
                {DAY_SHORT[i]}
                <span className="sr-only"> {d}</span>
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            {MEAL_PERIODS.map((m) => {
              const items = entries
                .filter((e) => e.day_of_week === day && e.meal_period === m)
                .sort((a, b) => a.position - b.position);
              return (
                <section key={m} className="card" aria-labelledby={`meal-${m}`}>
                  <h3 id={`meal-${m}`} className="font-bold">
                    {DAYS[day]} · {MEAL_LABEL[m]}
                  </h3>
                  {(() => {
                    const p = photos.find((x) => x.day_of_week === day && x.meal_period === m);
                    return (
                      <div className="mt-3 rounded-lg border border-dashed border-line p-3">
                        <p className="text-xs font-semibold">Meal photo</p>
                        {p ? (
                          <div className="mt-2">
                            <Photo {...p} alt={p.alt_text} sizes="320px" className="aspect-[4/3]" />
                            <p className="mt-1 text-xs text-navy-500">Alt text: {p.alt_text}</p>
                          </div>
                        ) : (
                          <p className="mt-1 text-xs text-navy-500">No photo for this meal.</p>
                        )}
                        {isAdmin ? (
                          <>
                            <form action={uploadMealPhoto} className="mt-2 grid gap-2">
                              <input type="hidden" name="version_id" value={open.id} />
                              <input type="hidden" name="day_of_week" value={day} />
                              <input type="hidden" name="meal_period" value={m} />
                              <label className="text-xs font-semibold" htmlFor={`photo-${m}`}>
                                {p ? 'Replace photo' : 'Add a photo'} (JPEG, PNG or WebP, up to 4 MB; shown in
                                landscape)
                              </label>
                              <input
                                id={`photo-${m}`}
                                name="photo"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                required
                                className="text-sm"
                              />
                              <label className="text-xs font-semibold" htmlFor={`alt-${m}`}>
                                Describe the photo (for screen readers)
                              </label>
                              <input
                                id={`alt-${m}`}
                                name="alt_text"
                                required
                                minLength={3}
                                maxLength={200}
                                className="field-input"
                                placeholder="e.g. Plate of pilau rice with beans"
                              />
                              <button className="btn-secondary" type="submit">
                                Upload photo
                              </button>
                            </form>
                            {p && (
                              <form action={removeMealPhoto} className="mt-2">
                                <input type="hidden" name="id" value={p.id} />
                                <input type="hidden" name="day_of_week" value={day} />
                                <button className="btn-danger" type="submit">
                                  Remove photo
                                </button>
                              </form>
                            )}
                          </>
                        ) : (
                          <p className="mt-1 text-xs text-navy-500">Only Administrators can change photos.</p>
                        )}
                      </div>
                    );
                  })()}
                  <ol className="mt-3 grid gap-3">
                    {items.map((it, idx) => (
                      <li key={it.id} className="rounded-lg border border-line p-3">
                        <form action={updateMenuEntry} className="grid gap-2">
                          <input type="hidden" name="id" value={it.id} />
                          <input type="hidden" name="day_of_week" value={day} />
                          <label className="text-xs font-semibold" htmlFor={`n-${it.id}`}>
                            Item
                          </label>
                          <input
                            id={`n-${it.id}`}
                            name="name"
                            defaultValue={it.name}
                            maxLength={80}
                            required
                            className="field-input"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-xs font-semibold" htmlFor={`l-${it.id}`}>
                                Source label
                              </label>
                              <input
                                id={`l-${it.id}`}
                                name="source_label"
                                defaultValue={it.source_label ?? ''}
                                maxLength={20}
                                className="field-input"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-semibold" htmlFor={`o-${it.id}`}>
                                Public note
                              </label>
                              <input
                                id={`o-${it.id}`}
                                name="note"
                                defaultValue={it.note ?? ''}
                                maxLength={120}
                                className="field-input"
                              />
                            </div>
                          </div>
                          <button className="btn-secondary" type="submit">
                            Save
                          </button>
                        </form>
                        <div className="mt-2 flex gap-2">
                          {(['up', 'down'] as const).map((dir) => (
                            <form key={dir} action={moveMenuEntry}>
                              <input type="hidden" name="id" value={it.id} />
                              <input type="hidden" name="dir" value={dir} />
                              <input type="hidden" name="day_of_week" value={day} />
                              <button
                                className="btn-quiet"
                                type="submit"
                                disabled={dir === 'up' ? idx === 0 : idx === items.length - 1}
                                aria-label={`Move ${it.name} ${dir}`}
                              >
                                {dir === 'up' ? '↑' : '↓'}
                              </button>
                            </form>
                          ))}
                          <form action={deleteMenuEntry} className="ml-auto">
                            <input type="hidden" name="id" value={it.id} />
                            <input type="hidden" name="day_of_week" value={day} />
                            <button className="btn-danger" type="submit" aria-label={`Remove ${it.name}`}>
                              Remove
                            </button>
                          </form>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {items.length === 0 && <p className="mt-2 text-sm text-navy-500">No items yet.</p>}
                  <form action={addMenuEntry} className="mt-3 grid gap-2 border-t border-line pt-3">
                    <input type="hidden" name="version_id" value={open.id} />
                    <input type="hidden" name="day_of_week" value={day} />
                    <input type="hidden" name="meal_period" value={m} />
                    <label className="text-xs font-semibold" htmlFor={`add-${m}`}>
                      Add an item
                    </label>
                    <input
                      id={`add-${m}`}
                      name="name"
                      maxLength={80}
                      required
                      className="field-input"
                      placeholder="e.g. PILAU RICE"
                    />
                    <button className="btn-primary" type="submit">
                      Add to {MEAL_LABEL[m].toLowerCase()}
                    </button>
                  </form>
                </section>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-navy-500">
            Source labels (for example “M/S”) are kept for staff and are not shown publicly until their meaning is
            confirmed.
          </p>
        </section>
      )}
    </>
  );
}
