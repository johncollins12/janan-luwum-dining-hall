import Link from 'next/link';
import { site } from '@/content/site';
import { MobileNav } from './mobile-nav';

export const NAV = [
  { href: '/', label: 'Home' },
  { href: '/menu', label: 'Menu' },
  { href: '/meal-plans', label: 'Meal Plans' },
  { href: '/snacks-drinks', label: 'Snacks & Drinks' },
  { href: '/gallery', label: 'Gallery' },
  { href: '/about', label: 'About' },
  { href: '/feedback', label: 'Feedback' },
  { href: '/contact', label: 'Contact' },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <div className="container-page flex min-h-16 items-center justify-between gap-4 py-2">
        <Link href="/" className="flex items-center gap-3 no-underline">
          {/* Decorative: the university's name is written right next to it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={site.crest.src}
            alt=""
            width={site.crest.width}
            height={site.crest.height}
            className="h-11 w-auto"
          />
          <span>
            <span className="block text-lg leading-tight font-extrabold text-plum-800 sm:text-xl">{site.name}</span>
            <span className="block text-xs text-navy-500">{site.university}</span>
          </span>
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV.slice(1).map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="btn-quiet no-underline">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/menu" className="btn-primary whitespace-nowrap px-3 no-underline sm:px-4">
            Today’s menu
          </Link>
          <MobileNav items={NAV} />
        </div>
      </div>
    </header>
  );
}
