import { expect, test } from '@playwright/test';
import { act, message, signIn, signOut, sql } from './helpers';

test.describe.configure({ mode: 'serial' });

const MESSAGE = 'The beans at lunch were cold today. Please check the serving line.';
const NAME = 'E2E Visitor Name';
const CONTACT = 'e2e.visitor@example.test';
const NOTE = 'Spoke to the kitchen supervisor about holding temperature.';

async function feedbackCount() {
  return Number((await sql<{ n: string }>('SELECT count(*) AS n FROM public.feedback_submissions'))[0]!.n);
}

test.describe('customer feedback', () => {
  test('validation errors are shown next to the fields and nothing is stored', async ({ page }) => {
    const before = await feedbackCount();
    await page.goto('/feedback');
    await act(page, () => page.getByRole('button', { name: 'Send feedback' }).click());
    await expect(message(page, 'Please check the highlighted fields.')).toBeVisible();
    await expect(page.getByText('Choose what your feedback is about.')).toBeVisible();
    await expect(page.getByText('Please write at least 10 characters.')).toBeVisible();
    await expect(page.getByLabel('Your message *')).toHaveAttribute('aria-invalid', 'true');
    // A contact detail without consent is refused.
    await page.getByLabel('What is your feedback about? *').selectOption('food');
    await page.getByLabel('Your message *').fill(MESSAGE);
    await page.getByLabel('Email or phone (if you want a reply)').fill(CONTACT);
    await act(page, () => page.getByRole('button', { name: 'Send feedback' }).click());
    await expect(page.getByText('Tick the box if you want us to contact you')).toBeVisible();
    await expect(page.getByLabel('Your message *')).toHaveValue(MESSAGE); // input kept
    expect(await feedbackCount()).toBe(before);
  });

  test('a bot filling the hidden field gets a success page but nothing is stored', async ({ page }) => {
    const before = await feedbackCount();
    await page.goto('/feedback');
    await page.getByLabel('What is your feedback about? *').selectOption('service');
    await page.getByLabel('Your message *').fill('Automated spam message from a bot.');
    await page.locator('input[name="website"]').evaluate((el: HTMLInputElement) => {
      el.value = 'http://spam.example';
    });
    await act(page, () => page.getByRole('button', { name: 'Send feedback' }).click());
    await expect(page.getByText('Thank you for your feedback')).toBeVisible();
    expect(await feedbackCount()).toBe(before);
  });

  test('a visitor sends feedback; only the fields given are stored and no IP address', async ({ page }) => {
    const before = await feedbackCount();
    await page.goto('/feedback');
    await page.getByLabel('What is your feedback about? *').selectOption('food');
    await page.getByLabel('Your message *').fill(MESSAGE);
    await page.getByLabel('2 out of 5').check();
    await page.getByLabel('You are a…').selectOption('resident_student');
    await page.getByLabel('Your name').fill(NAME);
    await page.getByLabel('Email or phone (if you want a reply)').fill(CONTACT);
    await page.getByLabel('You may contact me about this feedback.').check();
    await act(page, () => page.getByRole('button', { name: 'Send feedback' }).click());
    await expect(page.getByText('Thank you for your feedback')).toBeVisible();
    expect(await feedbackCount()).toBe(before + 1);
    const [row] = await sql<Record<string, unknown>>(`SELECT * FROM public.feedback_submissions WHERE message = $1`, [
      MESSAGE,
    ]);
    expect(row).toMatchObject({
      category: 'food',
      rating: 2,
      customer_group: 'resident_student',
      name: NAME,
      contact: CONTACT,
      consent_to_contact: true,
      status: 'new',
      internal_note: null,
      handled_by: null,
    });
    const cols = await sql<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'feedback_submissions'`,
    );
    expect(cols.map((c) => c.column_name).some((c) => /ip|addr|agent/.test(c))).toBe(false);
    // The visitor key stored for rate limiting is a 64-hex HMAC, not an address.
    const keys = await sql<{ client_key: string }>('SELECT client_key FROM public.feedback_rate_limits');
    for (const k of keys) expect(k.client_key).toMatch(/^[0-9a-f]{64}$/);
  });

  test('feedback is never shown publicly', async ({ page }) => {
    for (const p of ['/', '/menu', '/meal-plans', '/about', '/contact']) {
      await page.goto(p);
      await expect(page.locator('body')).not.toContainText('beans at lunch were cold');
    }
  });

  test('a reviewer reviews it; the audit trail records who, without copying the content', async ({ page }) => {
    await signIn(page, 'reviewer');
    await page.goto('/admin/feedback');
    await page.getByRole('link', { name: /beans at lunch were cold/ }).click();
    await expect(page.getByText(MESSAGE)).toBeVisible();
    await expect(page.getByText(`${CONTACT} (may be contacted)`)).toBeVisible();
    await page.getByLabel('Status').selectOption('in_review');
    await page.getByLabel('Internal note (staff only)').fill(NOTE);
    await act(page, () => page.getByRole('button', { name: 'Save review' }).click());
    await expect(message(page, 'Feedback updated.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0); // reviewers cannot delete
    const audit = JSON.stringify(await sql(`SELECT * FROM public.audit_log WHERE table_name = 'feedback_submissions'`));
    expect(audit).toContain('in_review');
    for (const secret of [MESSAGE, NAME, CONTACT, NOTE]) expect(audit).not.toContain(secret);
    // Inbox filters.
    await page.goto('/admin/feedback?status=in_review');
    await expect(page.getByRole('link', { name: /beans at lunch were cold/ })).toBeVisible();
    await page.goto('/admin/feedback?status=resolved');
    await expect(page.getByText('No feedback matches these filters.')).toBeVisible();
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Feedback, last 30 days' })).toBeVisible();
    await signOut(page);
  });

  test('an Administrator can delete feedback permanently, with confirmation', async ({ page }) => {
    await signIn(page, 'admin');
    await page.goto('/admin/feedback?status=all');
    await page.getByRole('link', { name: /beans at lunch were cold/ }).click();
    await page.getByLabel(/Delete permanently/).check();
    await act(page, () => page.getByRole('button', { name: 'Delete' }).click());
    await expect(message(page, 'Feedback deleted permanently.')).toBeVisible();
    expect((await sql(`SELECT 1 FROM public.feedback_submissions WHERE message = $1`, [MESSAGE])).length).toBe(0);
    const del = await sql<{ old_values: unknown }>(
      `SELECT old_values FROM public.audit_log WHERE table_name = 'feedback_submissions' AND action = 'delete'`,
    );
    expect(JSON.stringify(del)).not.toContain('beans');
    await signOut(page);
  });

  test('the per-visitor limit stops repeated submissions with a polite message', async ({ page }) => {
    await page.goto('/feedback');
    let limited = false;
    // Fixed 10-minute windows: if a window boundary falls mid-test, up to 21 attempts are needed.
    for (let i = 0; i < 25 && !limited; i++) {
      await page.goto('/feedback');
      await page.getByLabel('What is your feedback about? *').selectOption('other');
      await page.getByLabel('Your message *').fill(`Rate limit probe number ${i} for testing.`);
      await act(page, () => page.getByRole('button', { name: 'Send feedback' }).click());
      limited = await page.getByText('we have received several messages from you recently').isVisible();
    }
    expect(limited).toBe(true);
    const [row] = await sql<{ hits: number }>('SELECT max(hits) AS hits FROM public.feedback_rate_limits');
    expect(row?.hits).toBe(10);
  });
});
