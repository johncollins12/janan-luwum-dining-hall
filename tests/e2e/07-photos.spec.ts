import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, test, type Page } from '@playwright/test';
import { act, axe, message, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

const STORE = join(process.cwd(), 'dev/stack/.run/storage/menu-photos');

/** A real PORTRAIT JPEG with an EXIF marker that must not survive upload processing. */
async function jpegWithExif(color: string) {
  return sharp({ create: { width: 1800, height: 2400, channels: 3, background: color } })
    .withExif({ IFD0: { Artist: 'SECRET-EXIF-MARKER', Copyright: 'SECRET-EXIF-MARKER' } })
    .jpeg({ quality: 85 })
    .toBuffer();
}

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

test.describe('photos (A-19)', () => {
  test('Administrator adds a meal photo to a draft; it is processed and stays private until publication', async ({
    page,
  }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: /Start (editing|a new draft)/ }).click());
    await page.goto('/admin/menu?day=0');
    await page
      .locator('#photo-lunch')
      .setInputFiles({ name: 'pilau.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif('#c8903a') });
    await page.locator('#alt-lunch').fill('Plate of pilau rice with beans');
    await act(page, () =>
      page
        .locator('form', { has: page.locator('#photo-lunch') })
        .getByRole('button', { name: 'Upload photo' })
        .click(),
    );
    await expect(message(page, 'Photo added to the draft. It goes live when the menu is published.')).toBeVisible();
    await expect(page.getByAltText('Plate of pilau rice with beans')).toBeVisible();

    // Stored files: WebP, resized, and no EXIF data left.
    const files = readdirSync(join(STORE, 'meals'));
    expect(files.some((f) => f.endsWith('-thumb.webp'))).toBe(true);
    for (const f of files) {
      const buf = readFileSync(join(STORE, 'meals', f));
      expect(buf.includes(Buffer.from('SECRET-EXIF-MARKER'))).toBe(false);
      const meta = await sharp(buf).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      // A-28: a portrait upload is stored as 4:3 landscape (1600x1200 and a 640x480 thumbnail).
      expect([meta.width, meta.height]).toEqual(f.endsWith('-thumb.webp') ? [640, 480] : [1600, 1200]);
    }

    // Not public yet.
    await page.goto('/menu?day=sun&meal=lunch');
    await expect(page.getByAltText('Plate of pilau rice with beans')).toHaveCount(0);
  });

  test('a file that is not a photo is refused, whatever its name', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/menu?day=0');
    await page.locator('#photo-dinner').setInputFiles({
      name: 'fake.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('<?php echo "not an image"; ?>'),
    });
    await page.locator('#alt-dinner').fill('Not a real photo');
    await act(page, () =>
      page
        .locator('form', { has: page.locator('#photo-dinner') })
        .getByRole('button', { name: 'Upload photo' })
        .click(),
    );
    await expect(message(page, 'That file could not be read as a supported photo.')).toBeVisible();
  });

  test('content editors can see meal photos but not change them, and cannot open the gallery admin', async ({
    page,
  }) => {
    await signIn(page, 'editor');
    await page.goto('/admin/menu?day=0');
    await expect(page.getByAltText('Plate of pilau rice with beans')).toBeVisible();
    await expect(page.getByText('Only Administrators can change photos.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload photo' })).toHaveCount(0);
    await page.goto('/admin/gallery');
    await expect(page).toHaveURL(/notice=denied/);
  });

  test('publishing the menu makes the meal photo public, and the image file actually loads', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/menu');
    await act(page, () => page.getByRole('button', { name: 'Publish to website' }).click());
    await expect(message(page, 'Published.')).toBeVisible();
    await eventually(
      page,
      '/menu?day=sun&meal=lunch',
      async () => (await page.getByAltText('Plate of pilau rice with beans').count()) > 0,
    );
    const img = page.getByAltText('Plate of pilau rice with beans');
    await expect(img).toHaveAttribute(
      'src',
      /\/storage\/v1\/object\/public\/menu-photos\/meals\/[0-9a-f-]{36}-thumb\.webp$/,
    );
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(await axe(page)).toEqual([]);
  });

  test('gallery photos stay drafts until published, then appear on the Gallery page and the home page', async ({
    page,
  }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/gallery');
    await page.locator('#photo').setInputFiles({
      name: 'chapati.png',
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#e6b35a' } })
        .png()
        .toBuffer(),
    });
    await page.getByLabel('Describe the photo (for screen readers)').fill('Chapati and tea at breakfast');
    await page.getByLabel('Caption (optional, shown under the photo)').fill('Breakfast at the hall');
    await act(page, () => page.getByRole('button', { name: 'Upload as draft' }).click());
    await expect(message(page, 'Photo saved as a draft. Click Publish to show it on the website.')).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.goto('/gallery');
    await expect(page.getByText('Photos will appear here soon.')).toBeVisible();

    await page.goto('/admin/gallery');
    await act(page, () => page.getByRole('button', { name: 'Publish', exact: true }).click());
    await expect(message(page, 'Photo published.')).toBeVisible();
    await eventually(page, '/gallery', async () => (await page.getByText('Breakfast at the hall').count()) > 0);
    await expect(page.getByAltText('Chapati and tea at breakfast')).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await eventually(
      page,
      '/',
      async () => (await page.getByRole('heading', { name: 'From our kitchen' }).count()) > 0,
    );
    // Newest gallery photo is featured in the banner and is also in the slideshow (feedback item 3).
    await expect(page.locator('main section').first().getByAltText('Chapati and tea at breakfast')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Photos from the dining hall' }).getByAltText('Chapati and tea at breakfast'),
    ).toBeVisible();
  });

  test('home page shows published gallery photos as an accessible slideshow (A-22)', async ({ page, browser }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/gallery');
    await page.locator('#photo').setInputFiles({
      name: 'matooke.png',
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#6a8f3a' } })
        .png()
        .toBuffer(),
    });
    await page.getByLabel('Describe the photo (for screen readers)').fill('Steamed matooke with groundnut sauce');
    await act(page, () => page.getByRole('button', { name: 'Upload as draft' }).click());
    await act(page, () => page.getByRole('button', { name: 'Publish', exact: true }).click());
    await expect(message(page, 'Photo published.')).toBeVisible();

    const counter = page.getByTestId('slide-counter');
    await eventually(page, '/', async () => (await counter.count()) > 0 && (await counter.innerText()).endsWith('/ 2'));
    const show = page.getByRole('region', { name: 'Photos from the dining hall' });
    await expect(show).toHaveAttribute('aria-roledescription', 'carousel');
    expect(await axe(page)).toEqual([]);

    // Arrows move the slides; only gallery photos are in it (no meal photo).
    await page.getByRole('button', { name: 'Pause slideshow' }).click();
    await expect(page.getByRole('button', { name: 'Play slideshow' })).toBeVisible();
    const first = await counter.innerText();
    await page.getByRole('button', { name: 'Next photo' }).click();
    await expect(counter).not.toHaveText(first);
    await page.getByRole('button', { name: 'Previous photo' }).click();
    await expect(counter).toHaveText(first);
    await expect(show.getByAltText('Plate of pilau rice with beans')).toHaveCount(0);

    // Paused: stays put. Playing (pointer and focus away): advances on its own within ~5 s.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(6500);
    await expect(counter).toHaveText(first);
    await page.getByRole('button', { name: 'Play slideshow' }).click();
    await page.mouse.move(0, 0);
    await page.locator('h1').click();
    await expect(counter).not.toHaveText(first, { timeout: 8000 });

    // Visitors who prefer reduced motion get a paused slideshow.
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const calm = await ctx.newPage();
    await calm.goto('/');
    await expect(calm.getByRole('button', { name: 'Play slideshow' })).toBeVisible();
    const start = await calm.getByTestId('slide-counter').innerText();
    await calm.waitForTimeout(6500);
    await expect(calm.getByTestId('slide-counter')).toHaveText(start);
    await ctx.close();
  });

  test('archiving removes gallery photos from the site', async ({ page }) => {
    test.setTimeout(120_000); // several archive actions plus up to 60 s for the public page to refresh
    await signIn(page, 'admin');
    // Each round starts from a freshly loaded page, so a click never lands on a page that is still reloading.
    for (let round = 0; round < 10; round++) {
      await page.goto('/admin/gallery');
      await page.waitForLoadState('networkidle');
      const archive = page.getByRole('button', { name: 'Archive' });
      if ((await archive.count()) === 0) break;
      await act(page, () => archive.first().click());
      await expect(message(page, 'Photo archived')).toBeVisible();
    }
    await page.goto('/admin/gallery');
    await expect(page.getByRole('button', { name: 'Archive' })).toHaveCount(0);
    await eventually(page, '/gallery', async () => (await page.getByText('Photos will appear here soon.').count()) > 0);
  });

  test('gallery page works on a phone @mobile', async ({ page }) => {
    await page.goto('/gallery');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gallery');
    expect(await axe(page)).toEqual([]);
  });
});
