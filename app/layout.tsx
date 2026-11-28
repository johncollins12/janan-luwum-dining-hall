import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Janani Luwum Dining Hall', template: '%s · Janani Luwum Dining Hall' },
  description:
    'Breakfast, lunch and dinner at Janani Luwum Dining Hall, Uganda Christian University: weekly menu, semester meal plans and walk-in meals.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#7a1f5c' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
