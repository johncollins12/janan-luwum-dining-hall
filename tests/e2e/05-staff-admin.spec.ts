import { expect, test, type Page } from '@playwright/test';
import { act, message, signIn, signOut, sql, staff } from './helpers';

test.describe.configure({ mode: 'serial' });

function card(page: Page, name: string) {
  return page.locator('li.card', { has: page.getByText(name, { exact: true }) });
}

test.describe('staff administration', () => {
  test('an Administrator activates a pending account through the portal', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/staff');
    const spare = card(page, 'Test Spare');
    await expect(spare.getByText('pending')).toBeVisible();
    await spare.getByLabel('Role').selectOption('feedback_reviewer');
    await act(page, () => spare.getByRole('button', { name: 'Activate', exact: true }).click());
    await expect(message(page, 'Account activated.')).toBeVisible();
    await signOut(page);
    await signIn(page, 'spare');
    await expect(
      page.getByRole('navigation', { name: 'Staff portal' }).getByRole('link', { name: 'Feedback' }),
    ).toBeVisible();
    await signOut(page);
  });

  test('role changes take effect on the next request', async ({ page, browser }) => {
    const spareCtx = await browser.newContext();
    const sparePage = await spareCtx.newPage();
    await signIn(sparePage, 'spare');
    await signIn(page, 'admin');
    await page.goto('/admin/staff');
    const spare = card(page, 'Test Spare');
    await spare.getByLabel('Role').selectOption('content_editor');
    await act(page, () => spare.getByRole('button', { name: 'Change role' }).click());
    await expect(message(page, 'Role updated.')).toBeVisible();
    await sparePage.goto('/admin');
    const nav = sparePage.getByRole('navigation', { name: 'Staff portal' });
    await expect(nav.getByRole('link', { name: 'Menu' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Feedback' })).toHaveCount(0);
    await spareCtx.close();
  });

  test('deactivation ends access for an already signed-in person', async ({ page, browser }) => {
    const spareCtx = await browser.newContext();
    const sparePage = await spareCtx.newPage();
    await signIn(sparePage, 'spare');
    await expect(sparePage).toHaveURL(/\/admin$/);
    await signIn(page, 'admin');
    await page.goto('/admin/staff');
    const spare = card(page, 'Test Spare');
    await spare.getByLabel('Confirm deactivation').check();
    await act(page, () => spare.getByRole('button', { name: 'Deactivate', exact: true }).click());
    await expect(message(page, 'Account deactivated.')).toBeVisible();
    await expect(card(page, 'Test Spare').getByText('deactivated', { exact: true })).toBeVisible();
    await expect(card(page, 'Test Spare').getByRole('button', { name: 'Activate', exact: true })).toHaveCount(0); // no in-app reactivation (A-9)
    await sparePage.goto('/admin/menu');
    await expect(sparePage).toHaveURL(/state=inactive/);
    await expect(sparePage.getByText('This account has been deactivated.')).toBeVisible();
    await spareCtx.close();
  });

  test('the last active Administrator cannot remove themselves', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/staff');
    const me = card(page, 'Test Administrator');
    await me.getByLabel('Role').selectOption('content_editor');
    await act(page, () => me.getByRole('button', { name: 'Change role' }).click());
    await expect(message(page, 'That would leave no active Administrator, so it was refused.')).toBeVisible();
    await card(page, 'Test Administrator').getByLabel('Confirm deactivation').check();
    await act(page, () =>
      card(page, 'Test Administrator').getByRole('button', { name: 'Deactivate', exact: true }).click(),
    );
    await expect(message(page, 'That would leave no active Administrator, so it was refused.')).toBeVisible();
    const [row] = await sql<{ role: string; status: string }>(
      'SELECT role, status FROM public.staff_profiles WHERE id = $1',
      [staff('admin').id],
    );
    expect(row).toEqual({ role: 'administrator', status: 'active' });
  });

  test('the audit log shows privileged staff changes and who made them', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/audit?table=staff_profiles');
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    await expect(page.locator('tbody')).toContainText('Test Administrator');
    await expect(page.locator('tbody')).toContainText('role');
    await expect(page.locator('tbody')).toContainText('status');
  });

  test('staff can change their own name but not their role', async ({ page }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/account');
    await page.getByLabel('Your name').fill('Test Editor Renamed');
    await act(page, () => page.getByRole('button', { name: 'Save' }).click());
    await expect(message(page, 'Name updated.')).toBeVisible();
    await expect(page.getByText('Test Editor Renamed · Content editor')).toBeVisible();
    await expect(page.getByLabel('Role')).toHaveCount(0);
  });
});
