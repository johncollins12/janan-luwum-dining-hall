import type { MetadataRoute } from 'next';

const siteUrl = 'https://janani-luwum-dining-hall.com';

export default function sitemap(): MetadataRoute.Sitemap {
  const publicPaths = [
    '',
    '/about',
    '/contact',
    '/feedback',
    '/gallery',
    '/meal-plans',
    '/menu',
    '/privacy',
    '/snacks-drinks',
  ];

  return publicPaths.map((path) => ({
    url: `${siteUrl}${path}`,
    changeFrequency:
      path === '/menu' || path === '/snacks-drinks'
        ? 'daily'
        : 'weekly',
    priority:
      path === '' ? 1 : path === '/menu' ? 0.9 : 0.7,
  }));
}
