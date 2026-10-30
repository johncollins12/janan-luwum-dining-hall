import { expect, test } from '@playwright/test';
import { signIn, signOut, staff } from './helpers';

test.describe('staff sign-in and access control', () => {
  test('unknown or wrong credentials get one generic message', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Staff email').fill('nobody@staff.test');
    await page.getByLabel('Password').fill('wrong-password-123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'That email and password combination was not recognised.' }),
    ).toBeVisible();
    await page.getByLabel('Staff email').fill(staff('admin').email);
    await page.getByLabel('Password').fill('wrong-password-123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'That email and password combination was not recognised.' }),
    ).toBeVisible();
  });

  test('portal pages redirect to sign-in when signed out', async ({ page }) => {
    for (const p of ['/admin', '/admin/menu', '/admin/feedback', '/admin/staff', '/admin/audit']) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/admin\/login/);
    }
  });

  test('a pending account is told to wait and cannot reach the portal', async ({ page }) => {
    await signIn(page, 'pending');
    await expect(page.getByText('Your account is awaiting activation.')).toBeVisible();
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login\?state=inactive/);
  });

  test('editor sees only editor areas and is refused the rest', async ({ page }) => {
    await signIn(page, 'editor');
    await expect(page.getByRole('heading', { name: 'Welcome, Test Editor' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Staff portal' });
    await expect(nav.getByRole('link', { name: 'Menu' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Announcements' })).toBeVisible();
    for (const hidden of ['Meal plans', 'Contacts', 'Feedback', 'Staff', 'Audit log']) {
      await expect(nav.getByRole('link', { name: hidden })).toHaveCount(0);
    }
    for (const p of ['/admin/offerings', '/admin/contacts', '/admin/feedback', '/admin/staff', '/admin/audit']) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/admin\?notice=denied/);
      await expect(page.getByRole('alert').filter({ hasText: 'You do not have access to that page.' })).toBeVisible();
    }
    await signOut(page);
  });

  test('reviewer sees feedback only', async ({ page }) => {
    await signIn(page, 'reviewer');
    const nav = page.getByRole('navigation', { name: 'Staff portal' });
    await expect(nav.getByRole('link', { name: 'Feedback' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Menu' })).toHaveCount(0);
    await page.goto('/admin/menu');
    await expect(page).toHaveURL(/notice=denied/);
    await signOut(page);
  });

  test('administrator sees every area', async ({ page }) => {
    await signIn(page, 'admin');
    const nav = page.getByRole('navigation', { name: 'Staff portal' });
    for (const l of [
      'Dashboard',
      'Menu',
      'Meal plans',
      'Contacts',
      'Announcements',
      'Feedback',
      'Staff',
      'Audit log',
      'My account',
    ]) {
      await expect(nav.getByRole('link', { name: l })).toBeVisible();
    }
    await signOut(page);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('session cookies are httpOnly', async ({ page, context }) => {
    await signIn(page, 'editor');
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
    const cookies = (await context.cookies()).filter((c) => c.name.startsWith('sb-'));
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) expect(c.httpOnly, c.name).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain('sb-');
  });
});
