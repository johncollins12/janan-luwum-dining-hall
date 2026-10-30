import { expect, test } from '@playwright/test';
import { axe, signIn } from './helpers';

// Runs after the lifecycle suites, so pages contain published content and data.
test.describe('accessibility with real content', () => {
  for (const path of ['/', '/menu?day=sun&meal=lunch', '/menu?view=week', '/meal-plans', '/contact']) {
    test(`public ${path} has no WCAG 2.2 AA violations @mobile`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await axe(page)).toEqual([]);
    });
  }

  test('menu works with the keyboard alone', async ({ page }) => {
    await page.goto('/menu?day=sun&meal=breakfast');
    const lunch = page.getByRole('button', { name: 'Lunch' });
    await lunch.focus();
    await page.keyboard.press('Enter');
    await expect(lunch).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Sunday · Lunch' })).toBeVisible();
  });

  test('staff portal pages have no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/admin/login');
    expect(await axe(page)).toEqual([]);
    await signIn(page, 'admin');
    for (const p of [
      '/admin',
      '/admin/menu',
      '/admin/offerings',
      '/admin/contacts',
      '/admin/announcements',
      '/admin/feedback?status=all',
      '/admin/staff',
      '/admin/audit',
      '/admin/account',
    ]) {
      await page.goto(p);
      expect(await axe(page), p).toEqual([]);
    }
  });
});
