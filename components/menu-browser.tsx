'use client';

import { useEffect, useState } from 'react';
import { kampalaDayOfWeek } from '@/lib/format';
import { Photo } from '@/components/photo';
import {
  DAYS,
  DAY_SHORT,
  MEAL_LABEL,
  MEAL_PERIODS,
  type MealPeriod,
  type MealPhoto,
  type MenuEntry,
} from '@/lib/types';

function itemsFor(entries: MenuEntry[], day: number, meal: MealPeriod) {
  return entries.filter((e) => e.day_of_week === day && e.meal_period === meal).sort((a, b) => a.position - b.position);
}

function photoFor(photos: MealPhoto[], day: number, meal: MealPeriod) {
  return photos.find((p) => p.day_of_week === day && p.meal_period === meal);
}

/** Colour per meal (feedback item 3); text colours chosen for WCAG AA contrast. */
export const MEAL_STYLE: Record<MealPeriod, { band: string; edge: string }> = {
  breakfast: { band: 'bg-sun-400 text-navy-900', edge: 'border-t-sun-400' },
  lunch: { band: 'bg-plum-700 text-white', edge: 'border-t-plum-700' },
  dinner: { band: 'bg-navy-900 text-white', edge: 'border-t-navy-900' },
};

function MealList({ items, meal }: { items: MenuEntry[]; meal: MealPeriod }) {
  if (items.length === 0)
    return <p className="text-sm text-navy-500">No {MEAL_LABEL[meal].toLowerCase()} items listed.</p>;
  // Compact tiles instead of a long list (feedback item 2).
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((i) => (
        <li key={i.id} className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-semibold shadow-sm">
          {i.name}
          {i.note && <span className="block text-xs font-normal text-navy-700">{i.note}</span>}
        </li>
      ))}
    </ul>
  );
}

export function WeekGrid({ entries }: { entries: MenuEntry[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {DAYS.map((d, day) => (
        <section key={d} aria-labelledby={`week-${day}`} className="card">
          <h3 id={`week-${day}`} className="text-lg font-bold text-plum-800">
            {d}
          </h3>
          {MEAL_PERIODS.map((m) => (
            <div key={m} className="mt-3">
              <h4
                className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold tracking-wide uppercase ${MEAL_STYLE[m].band}`}
              >
                {MEAL_LABEL[m]}
              </h4>
              <div className="mt-2">
                <MealList items={itemsFor(entries, day, m)} meal={m} />
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

const DAY_PARAM = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function MenuBrowser({ entries, photos = [] }: { entries: MenuEntry[]; photos?: MealPhoto[] }) {
  // null until mounted: the server renders the full week (works without JavaScript and
  // keeps the cached page identical for every visitor), then the browser picks "today".
  const [day, setDay] = useState<number | null>(null);
  const [meal, setMeal] = useState<MealPeriod>('breakfast');
  const [week, setWeek] = useState(false);
  const [today, setToday] = useState<number>(0);

  useEffect(() => {
    const t = kampalaDayOfWeek();
    setToday(t);
    const q = new URLSearchParams(window.location.search);
    const qd = DAY_PARAM.indexOf(q.get('day') ?? '');
    const qm = q.get('meal') as MealPeriod | null;
    setDay(qd >= 0 ? qd : t);
    if (qm && MEAL_PERIODS.includes(qm)) setMeal(qm);
    setWeek(q.get('view') === 'week');
  }, []);

  useEffect(() => {
    if (day === null) return;
    const q = new URLSearchParams();
    if (week) q.set('view', 'week');
    else {
      q.set('day', DAY_PARAM[day]!);
      q.set('meal', meal);
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${q.toString()}`);
  }, [day, meal, week]);

  if (day === null || week) {
    return (
      <div>
        {day !== null && (
          <div className="mb-4">
            <button type="button" className="btn-secondary" onClick={() => setWeek(false)}>
              Back to one day
            </button>
          </div>
        )}
        <WeekGrid entries={entries} />
      </div>
    );
  }

  return (
    <div>
      <div role="group" aria-label="Day of the week" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {DAYS.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={i === day}
            onClick={() => setDay(i)}
            className="btn shrink-0 border border-line bg-white text-navy-900 aria-pressed:border-plum-700 aria-pressed:bg-plum-700 aria-pressed:text-white"
          >
            <span aria-hidden="true">{DAY_SHORT[i]}</span>
            <span className="sr-only">{d}</span>
            {i === today && <span className="rounded bg-sun-400 px-1.5 text-xs font-bold text-navy-900">Today</span>}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Meal" className="mt-3 flex flex-wrap gap-2">
        {MEAL_PERIODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === meal}
            onClick={() => setMeal(m)}
            className="btn border border-line bg-white text-navy-900 aria-pressed:border-navy-900 aria-pressed:bg-navy-900 aria-pressed:text-white"
          >
            {MEAL_LABEL[m]}
          </button>
        ))}
        <button type="button" className="btn-quiet ml-auto" onClick={() => setWeek(true)}>
          Full week
        </button>
      </div>
      <section
        aria-live="polite"
        aria-labelledby="day-heading"
        className={`card mt-4 border-t-8 ${MEAL_STYLE[meal].edge}`}
      >
        <h2 id="day-heading" className="text-xl font-bold text-plum-800">
          {DAYS[day]} · {MEAL_LABEL[meal]}
        </h2>
        {(() => {
          const p = photoFor(photos, day, meal);
          const list = <MealList items={itemsFor(entries, day, meal)} meal={meal} />;
          // With a photo: photo and dishes side by side on wide screens, stacked on phones (A-28).
          return p ? (
            <div className="mt-3 grid items-start gap-5 md:grid-cols-2">
              <Photo {...p} alt={p.alt_text} sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[4/3]" />
              <div>{list}</div>
            </div>
          ) : (
            <div className="mt-3">{list}</div>
          );
        })()}
      </section>
    </div>
  );
}

/** Compact "today" view for the home page. */
export function TodayMenu({ entries, photos = [] }: { entries: MenuEntry[]; photos?: MealPhoto[] }) {
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => setDay(kampalaDayOfWeek()), []);
  if (day === null) return <p className="text-navy-500">Loading today’s menu…</p>;
  return (
    <div>
      <p className="mb-3 font-semibold">{DAYS[day]}</p>
      <div className="grid gap-4 md:grid-cols-3">
        {MEAL_PERIODS.map((m) => (
          <section
            key={m}
            aria-labelledby={`today-${m}`}
            className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
          >
            <h3
              id={`today-${m}`}
              className={`px-4 py-2 text-sm font-bold tracking-wide uppercase ${MEAL_STYLE[m].band}`}
            >
              {MEAL_LABEL[m]}
            </h3>
            <div className="p-4">
              {(() => {
                const p = photoFor(photos, day, m);
                return p ? (
                  <div>
                    <Photo {...p} alt={p.alt_text} sizes="(min-width: 768px) 33vw, 100vw" className="aspect-[4/3]" />
                  </div>
                ) : null;
              })()}
              <div className="mt-2">
                <MealList items={itemsFor(entries, day, m)} meal={m} />
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
