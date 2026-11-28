import Link from 'next/link';
import { site } from '@/content/site';

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-navy-900 text-white">
      <div className="container-page grid gap-8 py-10 sm:grid-cols-3">
        <div>
          <p className="text-lg font-bold">{site.name}</p>
          <p className="mt-1 font-semibold italic text-sun-300">{site.slogan}</p>
          <p className="mt-1 text-sm text-white/80">{site.locationText}</p>
        </div>
        <div className="text-sm text-white/80">
          <p>Official website of {site.name}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid gap-2 text-sm">
            <li>
              <Link className="text-white" href="/feedback">
                Give feedback
              </Link>
            </li>
            <li>
              <Link className="text-white" href="/contact">
                Contact and location
              </Link>
            </li>
            <li>
              <Link className="text-white" href="/privacy">
                Privacy notice
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
