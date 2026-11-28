import type { Metadata, Viewport } from 'next';
import './globals.css';
import { site } from '@/content/site';

export const metadata: Metadata = {
  title: { default: 'Janani Luwum Dining Hall', template: '%s · Janani Luwum Dining Hall' },
  description:
    `${site.slogan}. Breakfast, lunch and dinner at ${site.name}, Uganda Christian University: weekly menu, semester meal plans and walk-in meals.`,
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#7a1f5c' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
