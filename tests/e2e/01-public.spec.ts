import { expect, test } from '@playwright/test';
import { axe } from './helpers';

const PAGES = [
  ['/', 'Janani Luwum Dining Hall'],
  ['/menu', 'Weekly menu'],
  ['/meal-plans', 'Meal plans'],
  ['/snacks-drinks', 'Snacks & Drinks'],
  ['/about', 'About Janani Luwum Dining Hall'],
  ['/feedback', 'Tell us what you think'],
  ['/contact', 'Contact us'],
  ['/privacy', 'Privacy notice'],
] as const;

test.describe('public site before any content is published', () => {
  for (const [path, heading] of PAGES) {
    test(`${path} renders, has one h1 and no WCAG 2.2 AA violations @mobile`, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
      expect(await page.locator('h1').count()).toBe(1);
      expect(await axe(page)).toEqual([]);
    });
  }

  test('official slogan appears on the homepage, about page and public footer @mobile', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main').getByText('Taste of home food', { exact: true })).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Taste of home food/);
    await page.goto('/about');
    await expect(page.locator('main').getByText('Taste of home food', { exact: true })).toBeVisible();
    await page.goto('/menu');
    await expect(page.locator('footer').getByText('Taste of home food', { exact: true })).toBeVisible();
  });

  test('unpublished content shows honest empty states, never placeholder prices', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('The weekly menu will appear here once the dining hall publishes it.')).toBeVisible();
    await expect(
      page.getByText('Meal plans and prices will appear here once the dining hall confirms them.'),
    ).toBeVisible();
    await expect(page.locator('body')).not.toContainText('UGX');
    await expect(page.getByRole('heading', { name: 'How to make payments' })).toHaveCount(0);
    await page.goto('/meal-plans');
    await expect(page.getByRole('heading', { name: 'How to make payments' })).toHaveCount(0);
    await page.goto('/contact');
    await expect(page.getByText('Contact details are being confirmed.')).toBeVisible();
    await expect(page.getByText('Opening hours are being confirmed.')).toBeVisible();
    await page.goto('/snacks-drinks');
    await expect(
      page.getByText('Products and prices will appear here once the dining hall publishes them.'),
    ).toBeVisible();
    await page.goto('/privacy');
    await expect(page.getByText('Awaiting confirmation')).toBeVisible();
  });

  test('navigation reaches every page @mobile', async ({ page, isMobile }) => {
    await page.goto('/');
    for (const label of ['Menu', 'Meal Plans', 'About', 'Feedback', 'Contact']) {
      if (isMobile) await page.getByRole('button', { name: 'Open site navigation' }).click();
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  });

  test('homepage shortcuts reach every product category even before publication @mobile', async ({ page }) => {
    for (const [label, category] of [['Snacks', 'snacks'], ['Drinks', 'drinks'], ['Ice cream', 'ice_cream'], ['Fast Foods (On Order)', 'fast_foods']]) {
      await page.goto('/');
      await page.getByRole('navigation', { name: 'Snacks Centre categories' }).getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(new RegExp(`/snacks-drinks#${category}$`));
      await expect(page.getByRole('region', { name: label, exact: true })).toBeVisible();
    }
    await page.goto('/');
    await page.getByRole('link', { name: 'FAST FOODS (ON ORDER)', exact: true }).first().click();
    await expect(page).toHaveURL(/\/snacks-drinks#fast_foods$/);
  });

  test('security headers are sent and no secret reaches the browser', async ({ page, request }) => {
    const res = await request.get('/');
    const h = res.headers();
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['strict-transport-security']).toContain('max-age=');
    expect(h['x-powered-by']).toBeUndefined();
    const admin = await request.get('/admin/login');
    expect(admin.headers()['x-robots-tag']).toContain('noindex');
    // Scan the HTML and every script the browser loads for server-only values.
    const secrets = [
      process.env.SUPABASE_PUBLISHABLE_KEY,
      process.env.RATE_LIMIT_SECRET,
      process.env.PW_FEEDBACK_WRITER,
      process.env.JWT_SECRET,
    ].filter((s): s is string => !!s && s.length > 10);
    const bodies: string[] = [];
    page.on('response', async (r) => {
      if (r.url().includes('/_next/') || r.request().resourceType() === 'document')
        bodies.push(await r.text().catch(() => ''));
    });
    for (const p of ['/', '/feedback', '/menu', '/admin/login']) await page.goto(p);
    await page.waitForLoadState('networkidle');
    const all = bodies.join('\n');
    expect(all.length).toBeGreaterThan(1000);
    for (const s of secrets)
      expect(all.includes(s), 'a server secret appeared in browser-delivered content').toBe(false);
  });

  test('the UCU crest shows in the header on every page and is decorative (A-24) @mobile', async ({ page }) => {
    for (const [path] of PAGES) {
      await page.goto(path);
      const crest = page.locator('header img[src="/brand/ucu-crest.webp"]');
      await expect(crest).toBeVisible();
      await expect(crest).toHaveAttribute('alt', '');
      await expect.poll(() => crest.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    }
  });

  test('health endpoint reports the database', async ({ request }) => {
    const r = await request.get('/api/health');
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual({ status: 'ok', database: 'ok' });
  });
});
