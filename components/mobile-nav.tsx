'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';

export function MobileNav({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="lg:hidden">
      <button
        type="button"
        className="btn-secondary w-11 px-0"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true" className="text-lg leading-none">
          {open ? '✕' : '☰'}
        </span>
        <span className="sr-only">{open ? 'Close site navigation' : 'Open site navigation'}</span>
      </button>
      {open && (
        <nav id={id} aria-label="Main" className="absolute inset-x-0 top-full border-b border-line bg-white shadow-lg">
          <ul className="container-page grid gap-1 py-3">
            {items.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={pathname === n.href ? 'page' : undefined}
                  className="block rounded-lg px-3 py-3 text-base font-semibold text-navy-900 no-underline hover:bg-plum-50 aria-[current=page]:bg-plum-50 aria-[current=page]:text-plum-800"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
