import { readFileSync, writeFileSync, openSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { act, axe, message, signIn, signOut } from './helpers';

test.describe.configure({ mode: 'serial' });

/** Public pages refresh on a 15 s interval (A-14); poll until the expected state appears (H1 target: 60 s). */
async function eventually(page: Page, path: string, check: () => Promise<boolean>) {
  await expect
    .poll(
      async () => {
        await page.goto(path);
        return check();
      },
      { timeout: 60_000, intervals: [1000, 2000, 3000] },
    )
    .toBe(true);
}

async function menuItems(page: Page, day = 'sun', meal = 'lunch') {
  await page.goto(`/menu?day=${day}&meal=${meal}`);
  const section = page.getByRole('region', { name: /Sunday · Lunch/ });
  // Nothing published yet (or the stale page predates the menu): report "no items".
  if (!(await section.isVisible({ timeout: 3000 }).catch(() => false))) return [];
  return section.locator('li').allInnerTexts();
}

async function addItem(page: Page, meal: 'breakfast' | 'lunch' | 'dinner', name: string) {
  await page.locator(`#add-${meal}`).fill(name);
  await act(page, () => page.getByRole('button', { name: `Add to ${meal}` }).click());
  await expect(itemForm(page, name)).toBeVisible();
}

function itemForm(page: Page, name: string) {
  return page.locator('li', { has: page.locator(`input[name="name"][value="${name}"]`) });
}

test.describe('content lifecycle through the portal', () => {
  test('editor builds a menu draft, previews it, and the CONFIRM guard blocks publishing', async ({ page }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Start a new draft' }).click());
    await expect(message(page, 'Draft created. The public site is unchanged until you publish.')).toBeVisible();
    await addItem(page, 'breakfast', 'AFRICAN TEA');
    await addItem(page, 'lunch', 'PILAU RICE');
    await addItem(page, 'lunch', 'BEANS STEW');
    await addItem(page, 'dinner', 'GREENS');
    // Reorder: BEANS STEW up above PILAU RICE.
    await act(page, () => page.getByRole('button', { name: 'Move BEANS STEW up' }).click());
    await expect(message(page, 'Order updated.')).toBeVisible();
    // A management question left in a note blocks publication.
    const greens = itemForm(page, 'GREENS');
    await greens.getByLabel('Public note').fill('CONFIRM: preferred name?');
    await act(page, () => greens.getByRole('button', { name: 'Save' }).click());
    await expect(message(page, 'Item saved.')).toBeVisible();
    await expect(message(page, /item\(s\) have a note starting “CONFIRM:”/)).toBeVisible();
    // Preview shows the draft; the public site still shows nothing.
    await page.getByRole('link', { name: 'Preview' }).click();
    await expect(page.getByRole('heading', { name: 'Preview: draft menu' })).toBeVisible();
    await expect(page.getByText('BEANS STEW')).toBeVisible();
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Some items are still marked CONFIRM.')).toBeVisible();
    await page.goto('/menu');
    await expect(page.getByText('The weekly menu has not been published yet.')).toBeVisible();
  });

  test('editor resolves the note and publishes; the public menu updates without a deployment', async ({ page }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/menu');
    const greens = itemForm(page, 'GREENS');
    await greens.getByLabel('Public note').fill('');
    await act(page, () => greens.getByRole('button', { name: 'Save' }).click());
    await expect(message(page, 'Item saved.')).toBeVisible();
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(
      message(page, 'Published. The public website will show this version within about 30 seconds.'),
    ).toBeVisible();
    const t0 = Date.now();
    await expect
      .poll(async () => (await menuItems(page)).join('|'), { timeout: 60_000, intervals: [1000, 2000] })
      .toBe('BEANS STEW|PILAU RICE');
    console.log(`H1 publish-to-visible: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  });

  test('edits to a new draft stay private until published; an earlier version can be restored', async ({ page }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Start editing (copy of live version)' }).click());
    await page.goto('/admin/menu?day=0');
    const pilau = itemForm(page, 'PILAU RICE');
    await pilau.getByLabel('Item').fill('PILAU RICE WITH PEAS');
    await act(page, () => pilau.getByRole('button', { name: 'Save' }).click());
    await expect(message(page, 'Item saved.')).toBeVisible();
    expect(await menuItems(page)).toEqual(['BEANS STEW', 'PILAU RICE']); // draft is not public
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await expect
      .poll(async () => (await menuItems(page)).join('|'), { timeout: 60_000, intervals: [1000, 2000] })
      .toBe('BEANS STEW|PILAU RICE WITH PEAS');
    // Roll back: restore the first published version as a new draft and publish it.
    await page.goto('/admin/menu');
    await page.getByText(/Earlier versions/).click();
    await act(page, () => page.getByRole('button', { name: 'Restore as new draft' }).first().click());
    await expect(message(page, 'A new draft was created from that earlier version.')).toBeVisible();
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await expect
      .poll(async () => (await menuItems(page)).join('|'), { timeout: 60_000, intervals: [1000, 2000] })
      .toBe('BEANS STEW|PILAU RICE');
  });

  test('meal-plan prices need Administrator verification, and re-verification after any change', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/offerings');
    await act(page, () => page.getByRole('button', { name: 'Start a new draft' }).click());
    const add = page.locator('form', { has: page.getByRole('heading', { name: 'Add an offering' }) });
    await add.getByLabel('Code').fill('PLAN-BLD');
    await add.getByLabel('Internal label').fill('Full Access / Full meal');
    await add.getByLabel('Public name').fill('Full Plan (test name)');
    await add.getByLabel('Price (UGX)').fill('1300000');
    await add.getByLabel('Price basis').selectOption('per_semester');
    await add.getByLabel('Show on website').check();
    await add.getByLabel('What is included (wording as approved)').fill('Breakfast, lunch and dinner');
    await act(page, () => add.getByRole('button', { name: 'Add' }).click());
    await expect(message(page, 'Offering added to the draft.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish to website' })).toHaveCount(0);
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await expect(message(page, 'Verified. It is now read-only and can be published.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0); // read-only
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await eventually(page, '/meal-plans', async () => (await page.getByText('UGX 1,300,000').count()) > 0);
    await expect(page.getByRole('heading', { name: 'Full Plan (test name)' })).toBeVisible();

    // Change the price: it cannot be published until verified again.
    await page.goto('/admin/offerings');
    await act(page, () => page.getByRole('button', { name: 'Start editing (copy of live version)' }).click());
    await page.getByLabel('Price (UGX)').first().fill('1400000');
    await act(page, () => page.getByRole('button', { name: 'Save' }).first().click());
    await expect(message(page, 'Offering saved in the draft.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish to website' })).toHaveCount(0);
    await page.goto('/meal-plans');
    await expect(page.getByText('UGX 1,300,000')).toBeVisible();
    await page.goto('/admin/offerings');
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await eventually(page, '/meal-plans', async () => (await page.getByText('UGX 1,400,000').count()) > 0);
  });

  test('contacts are verified and published; the Enquire action uses the published number', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/contacts');
    await act(page, () => page.getByRole('button', { name: 'Start a new draft' }).click());
    const add = page.locator('form', { has: page.getByRole('heading', { name: 'Add a contact detail' }) });
    await add.getByLabel('Label').fill('Enquiries');
    await add.getByLabel('Value').fill('0700 000 001');
    await add.getByLabel('Show on website').check();
    await act(page, () => add.getByRole('button', { name: 'Add' }).click());
    await expect(message(page, 'Contact added to the draft.')).toBeVisible();
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await eventually(
      page,
      '/contact',
      async () => (await page.getByRole('link', { name: '0700 000 001' }).count()) > 0,
    );
    await expect(page.getByRole('link', { name: '0700 000 001' })).toHaveAttribute('href', 'tel:0700000001');
    await eventually(
      page,
      '/meal-plans',
      async () => (await page.getByRole('link', { name: 'Enquire about Full Plan (test name) by phone' }).count()) > 0,
    );
    await expect(page.getByRole('link', { name: 'Enquire about Full Plan (test name) by phone' })).toHaveAttribute(
      'href',
      'tel:0700000001',
    );
  });

  test('payment details appear only after verification, with the flyer instructions (A-23)', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/contacts');
    await act(page, () => page.getByRole('button', { name: 'Start editing (copy of live version)' }).click());
    for (const [bank, number] of [
      ['Centenary Bank', '3100095767'],
      ['Stanbic Bank', '9030021267359'],
    ] as const) {
      const add = page.locator('form', { has: page.getByRole('heading', { name: 'Add a contact detail' }) });
      await add.getByLabel('Type').selectOption('bank_account');
      await add.getByLabel('Label').fill('Bank account');
      await add.getByLabel('Value').fill(number);
      await add.getByLabel('Account name (bank only)').fill('Pearlek Classic Hotels & Travel Courts Limited');
      await add.getByLabel('Bank name (bank only)').fill(bank);
      await add.getByLabel('Show on website').check();
      await act(page, () => add.getByRole('button', { name: 'Add' }).click());
      await expect(message(page, 'Contact added to the draft.')).toBeVisible();
    }
    // Draft only: nothing about payments is public yet.
    await page.goto('/meal-plans');
    await expect(page.getByRole('heading', { name: 'How to make payments' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('9030021267359');

    await page.goto('/admin/contacts');
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();

    await eventually(
      page,
      '/meal-plans',
      async () => (await page.getByRole('heading', { name: 'How to make payments' }).count()) > 0,
    );
    await expect(
      page.getByText('Please make all meal payments in the name of Pearlek Classic Hotels & Travel Courts Limited.'),
    ).toBeVisible();
    await expect(page.getByText('Ensure to include bank charges in all payments.')).toBeVisible();
    await expect(page.getByText('3100095767')).toBeVisible();
    await expect(page.getByText('9030021267359')).toBeVisible();
    await expect(page.getByText('Stanbic Bank')).toBeVisible();
    // Each bank card shows that bank's own logo (A-27), and the images actually load.
    for (const file of ['centenary', 'stanbic']) {
      const logo = page.locator(`#pay img[src="/banks/${file}.webp"]`);
      await expect(logo).toBeVisible();
      await expect.poll(() => logo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    }
    expect(await axe(page)).toEqual([]);
    // Same section on the Home page.
    await eventually(
      page,
      '/',
      async () => (await page.getByRole('heading', { name: 'How to make payments' }).count()) > 0,
    );
    await expect(page.getByText('Ensure to include bank charges in all payments.')).toBeVisible();
    await expect(page.getByText('9030021267359')).toBeVisible();
    expect(await axe(page)).toEqual([]);
    // Bank details are not listed on the Contact page.
    await page.goto('/contact');
    await expect(page.locator('body')).not.toContainText('9030021267359');
  });

  test('editor publishes an announcement and it appears on the home page; archiving removes it', async ({ page }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/announcements');
    const form = page.locator('form', { has: page.getByRole('heading', { name: 'New announcement' }) });
    await form.getByLabel('Title').fill('Dinner starts later on Friday');
    await form.getByLabel('Text').fill('Test announcement body.');
    await act(page, () => form.getByRole('button', { name: 'Save as draft' }).click());
    await expect(message(page, 'Announcement saved as a draft.')).toBeVisible();
    await act(page, () => page.getByRole('button', { name: 'Publish', exact: true }).click());
    await expect(message(page, 'Announcement published.')).toBeVisible();
    await eventually(
      page,
      '/',
      async () => (await page.getByRole('heading', { name: 'Dinner starts later on Friday' }).count()) > 0,
    );
    await page.goto('/admin/announcements');
    await act(page, () => page.getByRole('button', { name: 'Archive' }).first().click());
    await expect(message(page, 'Announcement archived')).toBeVisible();
    await eventually(
      page,
      '/',
      async () => (await page.getByRole('heading', { name: 'Dinner starts later on Friday' }).count()) === 0,
    );
    await page.goto('/admin');
    await signOut(page);
  });

  test('H2: with the database API down, the public menu keeps serving the last good version', async ({
    page,
    request,
  }) => {
    // Publish a change, then stop PostgREST before anyone views it.
    await signIn(page, 'editor');
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Start editing (copy of live version)' }).click());
    await page.goto('/admin/menu?day=0');
    const beans = itemForm(page, 'BEANS STEW');
    await beans.getByLabel('Item').fill('BEANS STEW (NEW)');
    await act(page, () => beans.getByRole('button', { name: 'Save' }).click());
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();

    const runDir = `${process.cwd()}/dev/stack/.run`;
    const pid = Number(readFileSync(`${runDir}/rest.pid`, 'utf8'));
    process.kill(pid, 'SIGTERM');
    await expect.poll(async () => (await request.get('/api/health')).status()).toBe(503);
    try {
      for (let i = 0; i < 3; i++) {
        const r = await page.goto('/menu?day=sun&meal=lunch');
        expect(r?.status()).toBe(200);
        const items = await page
          .getByRole('region', { name: /Sunday · Lunch/ })
          .locator('li')
          .allInnerTexts();
        expect(items).toEqual(['BEANS STEW', 'PILAU RICE']); // last good page, not an error or blank
      }
    } finally {
      const log = openSync(`${runDir}/rest.log`, 'a');
      const child = spawn(`${process.cwd()}/dev/bin/postgrest`, [`${runDir}/postgrest.conf`], {
        detached: true,
        stdio: ['ignore', log, log],
      });
      child.unref();
      writeFileSync(`${runDir}/rest.pid`, String(child.pid));
    }
    await expect.poll(async () => (await request.get('/api/health')).status(), { timeout: 20_000 }).toBe(200);
    // Once the API is back, the next requests regenerate the page with the published change.
    await expect.poll(async () => (await menuItems(page))[0], { timeout: 20_000 }).toBe('BEANS STEW (NEW)');
  });
});
