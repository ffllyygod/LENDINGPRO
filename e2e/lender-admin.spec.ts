import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import type { LenderChange, LenderDraft, LenderRules } from '../apps/api/src/contracts.ts';

// Changes are answered here, because the other tests share the same database.
// The API's own tests check that they are stored, protected and used.
const PASSWORD = 'a-test-password-only';

async function openAdmin(page: Page, { unlock = true, history = [] as LenderChange[] } = {}) {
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
  await page.route('**/api/lenders/history', (route) => route.fulfill({ json: history }));
  await page.goto('/lenders');
  if (!unlock) return;
  await page.getByLabel('Admin password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock editing' }).click();
  await expect(page.getByRole('button', { name: 'Add a lender by hand' })).toBeVisible();
}

test('shows every rule from the brief without a password', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/lenders');
  // By its heading, because the list of recent changes can name Lender B too.
  const lender = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Lender B', exact: true }) });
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
  // A character no password can have. The browser would refuse to send it.
  await page.getByLabel('Admin password').fill('pass\u2019word');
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

for (const [what, change, message] of [
  ['shows the newer version', { interestRateBp: 777 }, /Someone else changed Lender A/],
  ['closes the form', null, /Someone else removed Lender A/],
] as const) {
  test(`${what} when someone else got there first`, async ({ page }) => {
    await openAdmin(page);
    await page.getByRole('button', { name: 'Edit Lender A' }).click();
    await page.getByLabel('Safety buffer').fill('2.5');
    await page.route('**/api/lenders/A', (route) =>
      route.fulfill({ status: 409, json: { code: 'rules_changed', message: 'Lender rules have changed.' } }),
    );
    await page.route('**/api/lenders', async (route) => {
      const { rules, ...rest } = (await (await route.fetch()).json()) as LenderRules;
      const [first, ...others] = rules;
      const latest = change ? [{ ...first!, ...change }, ...others] : others;
      return route.fulfill({ json: { ...rest, rules: latest, canEdit: true } });
    });
    await page.getByRole('button', { name: 'Save lender' }).click();
    await expect(page.getByRole('alert').filter({ hasText: message })).toBeInViewport();
    if (change) {
      await expect(page.getByLabel('Interest rate')).toHaveValue('7.77');
      await expect(page.getByLabel('Safety buffer')).toHaveValue('3');
    } else {
      await expect(page.getByRole('button', { name: 'Add a lender by hand' })).toBeVisible();
    }
  });
}

test('shows what changed, and undoes it only when editing is unlocked', async ({ page }) => {
  const { rules } = (await (await page.request.get('/api/lenders')).json()) as LenderRules;
  const after = rules.find((rule) => rule.name === 'Lender B')!;
  const change = { at: '2026-12-23T10:00:00.000Z', action: 'edit' as const, after };
  const history: LenderChange[] = [
    { ...change, id: 2, before: { ...after, interestRateBp: 500 }, canUndo: true },
    { ...change, id: 1, before: { ...after, bufferBp: 200 }, canUndo: false },
  ];
  await openAdmin(page, { unlock: false, history });
  const recent = page.getByRole('region', { name: 'Recent changes' });
  await expect(recent).toContainText('Interest rate: from 5% to 5.89%');
  await expect(recent.getByRole('button')).toHaveCount(0);

  await page.getByLabel('Admin password').fill(PASSWORD);
  await page.keyboard.press('Enter');
  const undo = recent.getByRole('button', { name: 'Undo: Lender B changed' });
  await expect(undo).toHaveCount(1); // the older change is no longer the current one
  const request = page.waitForRequest('**/api/lenders/history/2/undo');
  await undo.click();
  expect((await request).postDataJSON()).toEqual({ rulesVersion: expect.any(String) as string });
  const status = page.getByRole('status');
  await expect(status).toHaveText('Lender B is back to its earlier rules.');
  await expect(status).toBeFocused();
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

test('fills in the form from a description, and saves only when asked', async ({ page }) => {
  await openAdmin(page);
  const writes: unknown[] = [];
  await page.route('**/api/lenders', async (route) => {
    if (route.request().method() === 'POST') writes.push(route.request().postDataJSON());
    await route.fallback();
  });
  await page.route('**/api/lenders/draft', async (route) => {
    const rules = (await (await page.request.get('/api/lenders')).json()) as LenderRules;
    const draft: LenderDraft = {
      action: 'add',
      basedOn: null,
      values: {
        name: 'Reef Bank',
        interestRate: '5.79',
        buffer: '3',
        rentShare: '80',
        cardCommitment: '3',
        minExpenseSingle: '2500',
        minExpenseCouple: '3900',
        minPerDependant: '900',
        maxDtiMultiple: '',
      },
      found: { interestRate: 'at 5.79%' },
      notes: ['Not used from your text: $395.'],
      rules: { ...rules, canEdit: true },
      trace: { tool: 't', provider: 'NVIDIA', model: 'm', promptVersion: 'v', attempts: 1, durationMs: 900 },
    };
    await route.fulfill({ json: draft });
  });

  const description = page.getByLabel(/Describe it in your own words/);
  await description.fill('Reef Bank at 5.79%, with a $395 fee');
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.getByLabel('Lender name')).toHaveValue('Reef Bank');
  await expect(page.getByText('From your words: “at 5.79%”')).toBeVisible();
  await expect(page.getByText('Not used from your text: $395.')).toBeVisible();
  await expect(page.getByLabel('Maximum DTI')).toHaveAccessibleDescription(/Please fill this in/);
  await expect(page.getByLabel('Minimum for a couple')).toHaveValue('3,900');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  expect(await page.evaluate(overflow)).toBe(0);
  expect(writes).toEqual([]);

  // Closing the form keeps the text, so it can be corrected.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(description).toHaveValue(/Reef Bank/);
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await page.getByLabel('Maximum DTI').fill('6.5');
  await page.getByRole('button', { name: 'Save lender' }).click();
  await expect(page.getByText('Reef Bank is saved. New calculations use these rules.')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ name: 'Reef Bank', minExpenseCouple: '3900', maxDtiMultiple: '6.5' });
  await expect(description).toHaveValue('');
});

test('keeps the text and the ordinary form when the AI is unavailable', async ({ page }) => {
  await openAdmin(page);
  const message = 'The AI is unavailable right now. You can still fill in the form yourself.';
  await page.route('**/api/lenders/draft', (route) =>
    route.fulfill({ status: 503, json: { code: 'assistant_unavailable', message } }),
  );
  await page.getByRole('button', { name: /^Same as Lender A/ }).click();
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.getByText(message)).toBeVisible();
  await expect(page.getByLabel(/Describe it in your own words/)).toHaveValue(/Coral Mutual/);
  await page.getByRole('button', { name: 'Add a lender by hand' }).click();
  await expect(page.getByLabel('Lender name')).toHaveValue('');
});
