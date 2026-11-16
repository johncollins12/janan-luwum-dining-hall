import Link from 'next/link';
import { site } from '@/content/site';
import { can, requireStaff } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/types';
import { signOut } from '../login/actions';

export const dynamic = 'force-dynamic';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireStaff();
  const r = profile.role;
  const links = [
    { href: '/admin', label: 'Dashboard', show: true },
    { href: '/admin/menu', label: 'Menu', show: can.editMenu(r) },
    { href: '/admin/offerings', label: 'Meal plans', show: can.manageSensitive(r) },
    { href: '/admin/contacts', label: 'Contacts', show: can.manageSensitive(r) },
    { href: '/admin/products', label: 'Snacks & Drinks', show: can.manageSensitive(r) },
    { href: '/admin/gallery', label: 'Gallery', show: can.manageSensitive(r) },
    { href: '/admin/announcements', label: 'Announcements', show: can.announcements(r) },
    { href: '/admin/feedback', label: 'Feedback', show: can.feedback(r) },
    { href: '/admin/staff', label: 'Staff', show: can.staff(r) },
    { href: '/admin/audit', label: 'Audit log', show: can.audit(r) },
    { href: '/admin/account', label: 'My account', show: true },
  ].filter((l) => l.show);
  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-line bg-navy-900 text-white">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <p className="font-bold">{site.name} · Staff portal</p>
            <p className="text-xs text-white/80">
              {profile.full_name} · {ROLE_LABEL[r]}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/" className="btn text-white no-underline hover:bg-white/10">
              View website
            </Link>
            <form action={signOut}>
              <button type="submit" className="btn border border-white/60 text-white hover:bg-white/10">
                Sign out
              </button>
            </form>
          </div>
        </div>
        <nav aria-label="Staff portal" className="container-page -mb-px flex gap-1 overflow-x-auto pb-0">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="shrink-0 rounded-t-lg px-3 py-2 text-sm font-semibold text-white/90 no-underline hover:bg-white/10"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
      <main id="main" className="container-page py-8">
        {children}
      </main>
    </div>
  );
}
