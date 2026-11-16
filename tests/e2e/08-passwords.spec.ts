import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { act, axe, message, signIn, signOut, staff } from './helpers';

test.describe.configure({ mode: 'serial' });

const MAIL = join(process.cwd(), 'dev/stack/.run/mail');

/** Newest reset link sent to `to`, decoded from the local mail catcher. */
async function resetLinkFor(to: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      () => {
        const files = readdirSync(MAIL)
          .filter((f) => f.endsWith('.eml'))
          .sort()
          .reverse();
        for (const f of files) {
          const raw = readFileSync(join(MAIL, f), 'utf8');
          if (!raw.includes(`To: ${to}`)) continue;
          const text = raw
            .replace(/=\r?\n/g, '')
            .replace(/=([0-9A-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
          const m = text.match(/https?:\/\/[^\s"<>]+\/auth\/v1\/verify\?[^\s"<>]+/);
          if (m) {
            link = m[0].replace(/&amp;/g, '&');
            return true;
          }
        }
        return false;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return link;
}

async function trySignIn(page: Page, email: string, password: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Staff email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Wait for an actual outcome: the dashboard, or the sign-in error.
  const welcome = page.getByRole('heading', { name: /^Welcome/ });
  const refused = page.getByText('That email and password combination was not recognised.');
  await expect(welcome.or(refused)).toBeVisible();
  return welcome.isVisible();
}

test.describe('passwords (A-29)', () => {
  test('staff change their own password; the current one is required', async ({ page }) => {
    const me = staff('editor');
    await signIn(page, 'editor');
    await page.goto('/admin/account');
    expect(await axe(page)).toEqual([]);
    const form = page.locator('form', { has: page.getByRole('heading', { name: 'Change password' }) });

    // Too short: the browser stops it before sending.
    await form.getByLabel('New password', { exact: true }).fill('short');
    expect(
      await form.getByLabel('New password', { exact: true }).evaluate((el: HTMLInputElement) => el.checkValidity()),
    ).toBe(false);

    await form.getByLabel('Current password').fill('not-my-password-123');
    await form.getByLabel('New password', { exact: true }).fill('Editor new password 2026');
    await form.getByLabel('Type the new password again').fill('Editor new password 2026');
    await act(page, () => form.getByRole('button', { name: 'Change password' }).click());
    await expect(message(page, 'Your current password is not correct.')).toBeVisible();

    await form.getByLabel('Current password').fill(me.password);
    await form.getByLabel('New password', { exact: true }).fill('Editor new password 2026');
    await form.getByLabel('Type the new password again').fill('Editor new password 2027');
    await act(page, () => form.getByRole('button', { name: 'Change password' }).click());
    await expect(message(page, 'The two passwords do not match.')).toBeVisible();

    await form.getByLabel('Current password').fill(me.password);
    await form.getByLabel('New password', { exact: true }).fill('Editor new password 2026');
    await form.getByLabel('Type the new password again').fill('Editor new password 2026');
    await act(page, () => form.getByRole('button', { name: 'Change password' }).click());
    await expect(message(page, 'Your password has been changed.')).toBeVisible();
    await signOut(page);

    expect(await trySignIn(page, me.email, me.password)).toBe(false);
    expect(await trySignIn(page, me.email, 'Editor new password 2026')).toBe(true);

    // Restore the original password so later test files can still sign in as the editor.
    await page.goto('/admin/account');
    await form.getByLabel('Current password').fill('Editor new password 2026');
    await form.getByLabel('New password', { exact: true }).fill(me.password);
    await form.getByLabel('Type the new password again').fill(me.password);
    await act(page, () => form.getByRole('button', { name: 'Change password' }).click());
    await expect(message(page, 'Your password has been changed.')).toBeVisible();
  });

  test('forgot password: the same answer for unknown emails, and a working one-time link', async ({ page }) => {
    const me = staff('reviewer');
    await page.goto('/admin/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Unknown address: same message, and no email is sent.
    await page.getByLabel('Staff email').fill('nobody-here@staff.test');
    await act(page, () => page.getByRole('button', { name: 'Send reset link' }).click());
    await expect(page.getByText('Check your email')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(
      readdirSync(MAIL).some((f) => readFileSync(join(MAIL, f), 'utf8').includes('To: nobody-here@staff.test')),
    ).toBe(false);

    // Real account: email arrives; the link opens the set-password page.
    await page.goto('/admin/forgot');
    await page.getByLabel('Staff email').fill(me.email);
    await act(page, () => page.getByRole('button', { name: 'Send reset link' }).click());
    await expect(page.getByText('Check your email')).toBeVisible();
    const link = await resetLinkFor(me.email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/admin\/reset-password$/);
    await expect(page.getByText(`For ${me.email}`)).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByLabel('New password', { exact: true }).fill('Reviewer reset password 2026');
    await page.getByLabel('Type the new password again').fill('Reviewer reset password 2027');
    await act(page, () => page.getByRole('button', { name: 'Set new password' }).click());
    await expect(page.getByText('The two passwords do not match.')).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill('Reviewer reset password 2026');
    await page.getByLabel('Type the new password again').fill('Reviewer reset password 2026');
    await act(page, () => page.getByRole('button', { name: 'Set new password' }).click());
    await expect(page).toHaveURL(/\/admin\?notice=/);
    await expect(message(page, 'Your new password is set.')).toBeVisible();
    await signOut(page);

    expect(await trySignIn(page, me.email, me.password)).toBe(false);
    expect(await trySignIn(page, me.email, 'Reviewer reset password 2026')).toBe(true);
    // Restore the original password for later test files.
    await page.goto('/admin/account');
    const restore = page.locator('form', { has: page.getByRole('heading', { name: 'Change password' }) });
    await restore.getByLabel('Current password').fill('Reviewer reset password 2026');
    await restore.getByLabel('New password', { exact: true }).fill(me.password);
    await restore.getByLabel('Type the new password again').fill(me.password);
    await act(page, () => restore.getByRole('button', { name: 'Change password' }).click());
    await expect(message(page, 'Your password has been changed.')).toBeVisible();
    await signOut(page);

    // The link works once only.
    await page.goto(link);
    await expect(page).toHaveURL(/state=link-expired/);
    await expect(page.getByText('That link has expired or was already used.')).toBeVisible();
  });

  test('the set-password page needs a valid link', async ({ page }) => {
    await page.goto('/admin/reset-password');
    await expect(page).toHaveURL(/state=link-expired/);
    await page.goto('/admin/auth/confirm?code=not-a-real-code');
    await expect(page).toHaveURL(/state=link-expired/);
    await page.goto('/admin/auth/confirm?code=x&next=https://evil.example');
    await expect(page).toHaveURL(/localhost:\d+\/admin\/login\?state=link-expired/);
  });
});
