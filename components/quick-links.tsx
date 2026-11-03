import Link from 'next/link';

type Icon = 'menu' | 'plans' | 'pay' | 'gallery' | 'feedback' | 'contact';
const PATHS: Record<Icon, string> = {
  menu: 'M4 5h16M4 12h16M4 19h10',
  plans: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3',
  pay: 'M3 7h18v10H3zM3 11h18M7 15h3',
  gallery: 'M4 5h16v14H4zM8 10a1.5 1.5 0 1 0 0-.01M20 16l-5-5-8 8',
  feedback: 'M4 5h16v10H9l-5 4z',
  contact: 'M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2',
};

export interface QuickLink {
  href: string;
  label: string;
  icon: Icon;
  tone: string; // background + text classes; each pair meets WCAG AA contrast
}

/** Grid of colourful shortcuts so visitors reach any section without scrolling (feedback items 2 and 3). */
export function QuickLinks({ links }: { links: QuickLink[] }) {
  return (
    <nav aria-label="Quick links" className="container-page relative z-10 -mt-8">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className={`flex h-full min-h-24 flex-col justify-between gap-2 rounded-2xl p-4 font-bold no-underline shadow-md transition-transform hover:-translate-y-0.5 ${l.tone}`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-7 w-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={PATHS[l.icon]} />
              </svg>
              <span>{l.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
