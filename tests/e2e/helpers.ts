import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import pg from 'pg';

export type Who = 'admin' | 'editor' | 'reviewer' | 'pending' | 'spare';
export function staff(who: Who) {
  const all = JSON.parse(readFileSync(process.env.E2E_STAFF_FILE!, 'utf8'));
  return all[who] as { id: string; email: string; password: string; full_name: string };
}

export async function signIn(page: Page, who: Who) {
  const s = staff(who);
  await page.goto('/admin/login');
  await page.getByLabel('Staff email').fill(s.email);
  await page.getByLabel('Password').fill(s.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
}

/** WCAG 2.2 A/AA automated checks; returns violations so failures show what broke. */
export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(' ')}`);
}

/** Direct read-only check of the test database (superuser, local socket). */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ host: '/tmp', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: process.env.DEV_DB });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}

export const flash = (page: Page) => page.getByRole('status').or(page.getByRole('alert'));
