import type { Metadata } from 'next';
import { MenuBrowser } from '@/components/menu-browser';
import { getPublishedMenu } from '@/lib/data/public';
import { formatDateTime } from '@/lib/format';

// A-14: time-based refresh (see lib/data/public.ts). Must be a literal for Next.js.
export const revalidate = 15;

export const metadata: Metadata = { title: 'Weekly menu' };

export default async function MenuPage() {
  const menu = await getPublishedMenu();
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-extrabold">Weekly menu</h1>
      {menu.publishedAt && (
        <p className="mt-1 text-sm text-navy-500">Last updated {formatDateTime(menu.publishedAt)}</p>
      )}
      <div className="mt-6">
        {menu.entries.length ? (
          <MenuBrowser entries={menu.entries} photos={menu.photos} />
        ) : (
          <p className="card text-navy-700">The weekly menu has not been published yet. Please check back soon.</p>
        )}
      </div>
    </div>
  );
}
