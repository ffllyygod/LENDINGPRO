import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import type { LenderRules } from '../apps/api/src/contracts.ts';

// Changes are answered here, because the other tests share the same database.
// The API's own tests check that they are stored, protected and used.
const PASSWORD = 'a-test-password-only';

async function openAdmin(page: Page, { unlock = true } = {}) {
  await page.route('**/api/lenders**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      const rules = (await (await route.fetch()).json()) as LenderRules;
      return route.fulfill({ json: { ...rules, canEdit: true } });
    }
    if (request.headers()['x-admin-password'] !== PASSWORD) {
      return route.fulfill({
        status: 401,
        json: { code: 'wrong_password', message: 'That password is not right.' },
      });
    }
    const rules = await page.request.get('/api/lenders');
    return route.fulfill({ json: { ...((await rules.json()) as LenderRules), canEdit: true } });
  });
  await page.goto('/lenders');
  if (!unlock) return;
  await page.getByLabel('Admin password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock editing' }).click();
  await expect(page.getByRole('button', { name: 'Add a lender' })).toBeVisible();
}

test('shows every rule from the brief without a password', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/lenders');
  const lender = page.getByRole('listitem').filter({ hasText: 'Lender B' });
  await expect(lender).toContainText('Interest rate5.89%');
  await expect(lender).toContainText('Card commitment3.8%');
  await expect(lender).toContainText('Minimum for a couple$4,000');
  await expect(lender).toContainText('Maximum DTI7×');
  await expect(page.getByRole('button', { name: /Edit|Remove|Add/ })).toHaveCount(0);
});

test('refuses a wrong password and keeps editing locked', async ({ page }) => {
  await openAdmin(page, { unlock: false });
  await page.getByLabel('Admin password').fill('not-the-password');
  await page.keyboard.press('Enter');
  await expect(page.getByText('That password is not right.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit|Remove|Add/ })).toHaveCount(0);
});

test('edits a lender and points at a mistake', async ({ page }) => {
  await openAdmin(page);
  await page.getByRole('button', { name: 'Edit Lender B' }).click();
  await expect(page.getByLabel('Lender name')).toBeFocused();
  await expect(page.getByLabel('Interest rate')).toHaveValue('5.89');

  let sent: unknown;
  await page.route('**/api/lenders/B', (route) => {
    sent = route.request().postDataJSON();
    const message = 'Interest rate must be 100% or less';
    return route.fulfill({
      status: 400,
      json: { code: 'invalid_input', message: 'Check', fields: [{ path: 'interestRate', message }] },
    });
  });
  await page.getByLabel('Interest rate').fill('589%');
  await page.getByRole('button', { name: 'Save lender' }).click();
  await expect(page.getByText('Interest rate must be 100% or less')).toBeVisible();
  await expect(page.getByLabel('Interest rate')).toBeFocused();
  expect(sent).toMatchObject({ name: 'Lender B', interestRate: '589', minExpenseCouple: '4000' });

  await page.unroute('**/api/lenders/B');
  await page.getByLabel('Interest rate').fill('5.5');
  await page.getByRole('button', { name: 'Save lender' }).click();
  await expect(page.getByText('Lender B is saved. New calculations use these rules.')).toBeVisible();
});

test('locks again after a reload', async ({ page }) => {
  await openAdmin(page);
  await page.reload();
  await expect(page.getByLabel('Admin password')).toHaveValue('');
});

for (const width of [360, 1280]) {
  test(`has no detectable accessibility problems on lender rules at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openAdmin(page);
    await page.getByRole('button', { name: 'Edit Lender A' }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id }) => id)).toEqual([]);
    const [content, screen] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      window.innerWidth,
    ]);
    expect(content).toBeLessThanOrEqual(screen!);
  });
}
