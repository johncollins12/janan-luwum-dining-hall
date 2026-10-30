import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WeekGrid } from '@/components/menu-browser';
import { requireStaff } from '@/lib/auth';
import type { MenuEntry } from '@/lib/types';

export const metadata = { title: 'Menu preview' };

export default async function MenuPreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db } = await requireStaff(['administrator', 'content_editor']);
  const { data: v } = await db
    .from('content_versions')
    .select('id, status')
    .eq('id', id)
    .eq('section', 'menu')
    .maybeSingle();
  if (!v) notFound();
  const { data } = await db.from('menu_entries').select('*').eq('version_id', id).order('position');
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">Preview: draft menu</h1>
        <Link className="btn-secondary no-underline" href="/admin/menu">
          Back to editor
        </Link>
      </div>
      <p className="mb-4 rounded-lg bg-sun-300/40 p-3 text-sm">
        This is how the menu will look once published. The public website is unchanged.
      </p>
      <WeekGrid entries={(data ?? []) as MenuEntry[]} />
    </>
  );
}
