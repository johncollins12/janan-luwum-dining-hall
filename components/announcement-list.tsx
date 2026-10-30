'use client';

import { useEffect, useState } from 'react';
import type { Announcement } from '@/lib/types';

/** Applies each announcement's start/end window in the browser (v3 §5.4). */
export function AnnouncementList({ items }: { items: Announcement[] }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  if (now === null) return null;
  const live = items.filter((a) => Date.parse(a.starts_at) <= now && (!a.ends_at || Date.parse(a.ends_at) > now));
  if (live.length === 0) return null;
  return (
    <section aria-labelledby="announcements-heading" className="container-page mt-8">
      <h2 id="announcements-heading" className="sr-only">
        Announcements
      </h2>
      <div className="grid gap-3">
        {live.map((a) => (
          <article key={a.id} className="rounded-xl border-l-4 border-sun-400 bg-white p-4 shadow-sm">
            <h3 className="font-bold">{a.title}</h3>
            <p className="mt-1 whitespace-pre-line text-sm">{a.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
