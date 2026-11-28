import sharp from 'sharp';
import { expect, test, type Page } from '@playwright/test';
import { act, axe, message, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

const photo = async (color: string, name: string) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background: color } })
    .jpeg()
    .toBuffer(),
});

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

async function addProduct(page: Page, category: string, name: string, price: string, color: string) {
  const form = page.locator('form', { has: page.getByRole('heading', { name: 'Add a product' }) });
  await form.getByLabel('Section', { exact: true }).selectOption(category);
  await form.getByLabel('Product name').fill(name);
  await form.getByLabel('Price (UGX)').fill(price);
  await form.getByLabel(/^Photo/).setInputFiles(await photo(color, `${name}.jpg`));
  await act(page, () => form.getByRole('button', { name: 'Add product' }).click());
  await expect(message(page, 'Product added to the draft.')).toBeVisible();
}

test.describe('Snacks & Drinks products (A-30)', () => {
  test('only Administrators can manage products', async ({ page }) => {
    await signIn(page, 'editor');
    await expect(
      page.getByRole('navigation', { name: 'Staff portal' }).getByRole('link', { name: 'Snacks & Drinks' }),
    ).toHaveCount(0);
    await page.goto('/admin/products');
    await expect(page).toHaveURL(/notice=denied/);
  });

  test('an Administrator builds a catalogue; it stays private until verified and published', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page, 'admin');
    await page.getByRole('navigation', { name: 'Staff portal' }).getByRole('link', { name: 'Snacks & Drinks' }).click();
    await expect(page.getByRole('heading', { name: 'Snacks & Drinks', level: 1 })).toBeVisible();
    await act(page, () => page.getByRole('button', { name: 'Start a new draft' }).click());

    await addProduct(page, 'snacks', 'Samosa', '1,000', '#c8903a');
    await addProduct(page, 'drinks', 'Mineral water 500ml', '1500', '#3a7ac8');
    await addProduct(page, 'ice_cream', 'Vanilla cone', '3000', '#f1e3c4');
    await addProduct(page, 'fast_foods', 'Chicken and chips', '10000', '#c8903a');
    expect(await axe(page)).toEqual([]);

    // Validation: a duplicate name in the same section, and a missing price.
    const form = page.locator('form', { has: page.getByRole('heading', { name: 'Add a product' }) });
    await form.getByLabel('Section', { exact: true }).selectOption('snacks');
    await form.getByLabel('Product name').fill('Samosa');
    await form.getByLabel('Price (UGX)').fill('1200');
    await form.getByLabel(/^Photo/).setInputFiles(await photo('#aa5500', 'dup.jpg'));
    await act(page, () => form.getByRole('button', { name: 'Add product' }).click());
    await expect(message(page, 'There is already a product called "Samosa" in that section.')).toBeVisible();

    // Edit a price without replacing the photo.
    const samosa = page.locator('li.card', { has: page.locator('input[name="name"][value="Samosa"]') });
    await samosa.getByLabel('Price (UGX)').fill('1200');
    await act(page, () => samosa.getByRole('button', { name: 'Save Samosa' }).click());
    await expect(message(page, 'Product saved in the draft.')).toBeVisible();

    // Not public yet, and cannot be published unverified.
    await page.goto('/snacks-drinks');
    await expect(
      page.getByText('Products and prices will appear here once the dining hall publishes them.'),
    ).toBeVisible();
    await page.goto('/admin/products');
    await expect(page.getByRole('button', { name: 'Publish to website' })).toHaveCount(0);
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await expect(page.getByRole('button', { name: 'Save Samosa' })).toHaveCount(0); // read-only once verified
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();

    await eventually(page, '/snacks-drinks', async () => (await page.getByText('UGX 1,200').count()) > 0);
    for (const [section, name, price] of [
      ['Snacks', 'Samosa', 'UGX 1,200'],
      ['Drinks', 'Mineral water 500ml', 'UGX 1,500'],
      ['Ice cream', 'Vanilla cone', 'UGX 3,000'],
      ['Fast Foods (On Order)', 'Chicken and chips', 'UGX 10,000'],
    ] as const) {
      const sec = page.getByRole('region', { name: section });
      await expect(sec.getByRole('heading', { name })).toBeVisible();
      await expect(sec.getByText(price)).toBeVisible();
      const img = sec.getByAltText(name);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
      await expect(img).toHaveAttribute('src', /\/menu-photos\/products\/[0-9a-f-]{36}-thumb\.webp$/);
      const trigger = sec.getByRole('button', { name: `View photo of ${name}` });
      await trigger.click();
      const viewer = page.getByRole('dialog', { name: `Photo of ${name}` });
      await expect(viewer).toBeVisible();
      const full = viewer.getByRole('img', { name });
      await expect(full).toHaveAttribute('src', /\/menu-photos\/products\/[0-9a-f-]{36}\.webp$/);
      await expect.poll(() => full.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
      await viewer.getByRole('button', { name: 'Close photo' }).click();
      await expect(viewer).not.toBeVisible();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(viewer).not.toBeVisible();
    }
    expect(await axe(page)).toEqual([]);
  });

  test('a price change after publication stays private until verified and published again', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page, 'admin');
    await page.goto('/admin/products');
    await act(page, () => page.getByRole('button', { name: 'Start editing (copy of live version)' }).click());
    const water = page.locator('li.card', { has: page.locator('input[name="name"][value="Mineral water 500ml"]') });
    await water.getByLabel('Price (UGX)').fill('2000');
    await act(page, () => water.getByRole('button', { name: 'Save Mineral water 500ml' }).click());
    await expect(message(page, 'Product saved in the draft.')).toBeVisible();
    await page.goto('/snacks-drinks');
    await expect(page.getByRole('region', { name: 'Drinks' }).getByText('UGX 1,500')).toBeVisible();
    await page.goto('/admin/products');
    await page.getByLabel('I have checked every detail with management').check();
    await act(page, () => page.getByRole('button', { name: 'Verify' }).click());
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await eventually(page, '/snacks-drinks', async () => (await page.getByText('UGX 2,000').count()) > 0);
  });

  test('visitors reach Snacks & Drinks from the main menu and jump between sections @mobile', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    if (isMobile) await page.getByRole('button', { name: 'Open site navigation' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Snacks & Drinks' }).click();
    await expect(page.getByRole('heading', { name: 'Snacks & Drinks', level: 1 })).toBeVisible();
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Ice cream' }).click();
    await expect(page).toHaveURL(/#ice_cream$/);
    await expect(page.getByRole('heading', { name: 'Ice cream', level: 2 })).toBeInViewport();
    expect(await axe(page)).toEqual([]);
  });
});
