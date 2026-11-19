import sharp from 'sharp';
import { expect, test } from '@playwright/test';
import { act, message, signIn } from './helpers';

/** A phone-camera-sized photo: 4000x3000 of noisy pixels, well over 5 MB as a JPEG. */
async function phonePhoto() {
  const w = 4000;
  const h = 3000;
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 97 })
    .toBuffer();
}

test.describe('large phone photos (A-31)', () => {
  test('a gallery photo straight from a phone camera uploads without crashing @mobile', async ({ page }) => {
    const big = await phonePhoto();
    expect(big.length).toBeGreaterThan(6 * 1024 * 1024);
    await signIn(page, 'admin');
    await page.goto('/admin/gallery');
    await page.locator('#photo').setInputFiles({ name: 'IMG_20261118.jpg', mimeType: 'image/jpeg', buffer: big });
    // The browser shrinks the photo first; the form refuses to submit until it is ready.
    await expect(page.locator('#photo-status')).toHaveText(/Photo ready \(\d+\.\d MB\)\./, { timeout: 20_000 });
    const sent = await page.locator('#photo').evaluate((el: HTMLInputElement) => el.files?.[0]?.size ?? 0);
    expect(sent).toBeLessThan(3 * 1024 * 1024);
    await page.getByLabel('Describe the photo (for screen readers)').fill('Large phone photo test');
    await act(page, () => page.getByRole('button', { name: 'Upload as draft' }).click());
    await expect(message(page, 'Photo saved as a draft.')).toBeVisible();
    await expect(page.getByText('Application error')).toHaveCount(0);
  });
});

test.describe('large phone photos: products (A-31)', () => {
  test('a Snacks & Drinks product with a phone-camera photo saves @mobile', async ({ page }) => {
    test.setTimeout(120_000);
    const big = await phonePhoto();
    await signIn(page, 'admin');
    await page.goto('/admin/products');
    const start = page.getByRole('button', { name: /Start (editing|a new draft)/ });
    if (await start.count()) await act(page, () => start.first().click());
    const form = page.locator('form', { has: page.getByRole('heading', { name: 'Add a product' }) });
    await form.getByLabel('Section', { exact: true }).selectOption('drinks');
    await form.getByLabel('Product name').fill(`Phone photo product ${Date.now()}`);
    await form.getByLabel('Price (UGX)').fill('2500');
    await form.locator('#photo-new').setInputFiles({ name: 'IMG_PHONE.jpg', mimeType: 'image/jpeg', buffer: big });
    await expect(page.locator('#photo-new-status')).toHaveText(/Photo ready/, { timeout: 20_000 });
    await act(page, () => form.getByRole('button', { name: 'Add product' }).click());
    await expect(message(page, 'Product added to the draft.')).toBeVisible();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
  });
});

test.describe('lost upload replies (A-34)', () => {
  test('if the reply to an upload is lost after saving, the page reloads and lists the product @mobile', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, 'admin');
    await page.goto('/admin/products');
    const start = page.getByRole('button', { name: /Start (editing|a new draft)/ });
    if (await start.count()) await act(page, () => start.first().click());

    // Recreate the live failure: the request reaches the server (which saves the product),
    // then the reply is dropped before it reaches the browser ("Failed to fetch").
    let dropped = 0;
    await page.route('**/api/admin/upload**', async (route) => {
      const req = route.request();
      if (req.method() === 'POST' && dropped === 0) {
        dropped++;
        // route.fetch() sends from the test runner, not the browser, so add the same-site marker.
        await route.fetch({ headers: { ...(await req.allHeaders()), 'sec-fetch-site': 'same-origin' } });
        await route.abort('connectionreset');
        return;
      }
      await route.continue();
    });

    const name = `Lost reply product ${Date.now()}`;
    const form = page.locator('form', { has: page.getByRole('heading', { name: 'Add a product' }) });
    await form.getByLabel('Section', { exact: true }).selectOption('snacks');
    await form.getByLabel('Product name').fill(name);
    await form.getByLabel('Price (UGX)').fill('1500');
    await form.locator('#photo-new').setInputFiles({
      name: 'small.jpg',
      mimeType: 'image/jpeg',
      buffer: await sharp({ create: { width: 800, height: 600, channels: 3, background: '#c86a3a' } })
        .jpeg()
        .toBuffer(),
    });
    await form.getByRole('button', { name: 'Add product' }).click();

    await expect(page.getByText('The upload could not be confirmed.')).toBeVisible({ timeout: 30_000 });
    expect(dropped).toBe(1);
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    await expect(page.locator(`input[name="name"][value="${name}"]`)).toHaveCount(1); // saved once, listed
  });
});

test.describe('upload address protection (A-35)', () => {
  test('uploads from another site, or without signing in, are refused', async ({ request, baseURL }) => {
    const form = { kind: 'gallery' };
    const foreign = await request.post('/api/admin/upload?kind=gallery', {
      headers: { origin: 'https://evil.example' },
      multipart: { alt_text: 'x' },
    });
    expect(foreign.status()).toBe(403);
    const anon = await request.post(`/api/admin/upload?kind=${form.kind}`, {
      headers: { origin: baseURL! },
      multipart: {
        alt_text: 'Unsigned upload',
        photo: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('x') },
      },
    });
    const body = await anon.json();
    expect(body.url ?? '').toMatch(/^\/admin\/login/); // not signed in: sent to sign-in, nothing saved
    const bad = await request.post('/api/admin/upload?kind=nope', { headers: { origin: baseURL! } });
    expect(bad.status()).toBe(400);
  });
});
