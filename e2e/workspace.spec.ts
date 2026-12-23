import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

const COUPLE = 'Couple with two children';

async function loadCouple(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: COUPLE }).click();
  await expect(page.getByRole('heading', { name: /borrow up to \$935,000/ })).toBeVisible();
}

const row = (page: Page, name: RegExp) => page.getByRole('row', { name });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const calculateAgain = (page: Page) => page.getByRole('button', { name: 'Calculate again' }).last();

/** One short line per problem, so a failure is readable. */
async function problems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 120)}`));
}

test('compares case 2 and explains lender B', { tag: '@smoke' }, async ({ page }) => {
  await loadCouple(page);
  await expect(row(page, /^Maximum/).getByRole('cell')).toHaveText([
    /\$935,000Equal highest/,
    '$926,000',
    /\$935,000Equal highest/,
  ]);
  await expect(row(page, /^Monthly repayment/).getByRole('cell')).toHaveText([
    '$5,660.01',
    '$5,486.52',
    '$5,781.30',
  ]);
  await expect(row(page, /^Limited by/).getByRole('cell')).toHaveText([/DTI/, /servicing/, /DTI/]);

  await page.getByRole('button', { name: 'Show working for Lender B' }).click();
  const working = page.getByRole('region', { name: /How Lender B/ });
  await expect(working).toContainText('Lender minimum. Client declared $4,500');
  await expect(working).toContainText('Left each month$7,380');
  await expect(working).toContainText('$926,297.26');
  await expect(working).toContainText('$1,095,000.00');
});

test('moves focus to the results, using the keyboard only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: COUPLE }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /\$935,000/ })).toBeFocused();
});

test('saves, survives a reload, reopens, edits and recalculates', { tag: '@smoke' }, async ({ page }) => {
  await loadCouple(page);
  await page.getByLabel('Scenario name').fill('Smith family');
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Saved scenarios' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Smith family/ })
    .click();
  await expect(page.getByLabel('Credit card limits')).toHaveValue('15,000');

  await page.getByLabel('Credit card limits').fill('5000');
  await expect(page.getByText('You changed the details below.')).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await calculateAgain(page).click();
  await expect(page.getByRole('heading', { name: /\$973,000/ })).toBeVisible();
  await expect(page.getByText('Changes not saved')).toBeVisible();
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Saved scenarios' }).click();
  await expect(page.getByRole('button', { name: /Smith family.*\$973,000/ })).toBeVisible();
});

test('keeps edits when another tab saved first', async ({ page, context }) => {
  await loadCouple(page);
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();

  const second = await context.newPage();
  await second.goto('/');
  await second.getByRole('button', { name: 'Saved scenarios' }).click();
  await second
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(COUPLE) })
    .click();
  await second.getByLabel('Scenario name').fill('From tab two');
  await save(second).click();
  await expect(second.getByText(/^Saved \d/)).toBeVisible();

  await page.getByLabel('Scenario name').fill('From tab one');
  await save(page).click();
  await expect(page.getByText('This scenario was saved in another tab.')).toBeVisible();
  await expect(page.getByLabel('Scenario name')).toHaveValue('From tab one');
  await page.getByRole('button', { name: 'Save as new' }).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();
});

test('hides saved scenarios from another browser', async ({ page, browser }) => {
  await loadCouple(page);
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto('/');
  await stranger.getByRole('button', { name: 'Saved scenarios' }).click();
  await expect(stranger.getByText('Nothing saved yet.')).toBeVisible();
});

test('names every invalid field and keeps what was typed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Calculate' }).click();
  const summary = page.getByRole('alert').filter({ hasText: 'details need fixing' });
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveCount(9);

  await loadCouple(page);
  await page.getByRole('textbox', { name: 'Net income' }).fill('-5');
  await calculateAgain(page).click();
  await page.getByRole('link', { name: 'Net income cannot be negative' }).click();
  await expect(page.getByRole('textbox', { name: 'Net income' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Net income' })).toHaveValue('-5');
  await expect(page.getByRole('textbox', { name: 'Gross income' })).toHaveValue('160,000');
});

test('shows errors that only the API can find', async ({ page }) => {
  await loadCouple(page);
  await page.getByLabel('Dependants').fill('1.5');
  await calculateAgain(page).click();
  await expect(page.getByRole('link', { name: 'Number of dependants must be a whole number' })).toBeVisible();
});

test('counts expenses typed by the week, and reopens them as typed', { tag: '@smoke' }, async ({ page }) => {
  await loadCouple(page);
  const expenses = page.getByRole('textbox', { name: 'Living expenses' });
  const period = page.getByLabel('Living expenses: how often');
  await expenses.fill('1600');
  await period.selectOption('a week');
  await expect(page.getByText('Counted as 52 weeks a year')).toBeVisible();
  await calculateAgain(page).click();
  // 1,600 × 52 ÷ 12. It is above every lender's minimum, so every lender uses it.
  await expect(page.getByText('Counted as $6,933.33 a month')).toBeVisible();
  await page.getByRole('button', { name: 'Show working for Lender B' }).click();
  await expect(page.getByRole('region', { name: /How Lender B/ })).toContainText('$6,933.33');
  await expect(page.locator('article')).toContainText('$6,933.33 a month ($1,600 a week)');

  await page.getByLabel('Scenario name').fill('Weekly budget');
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Saved scenarios' }).click();
  await page.getByRole('button', { name: /Weekly budget/ }).click();
  await expect(expenses).toHaveValue('1,600');
  await expect(period).toHaveValue('week');
});

test('keeps the work on screen during a visit to the lender rules', async ({ page }) => {
  await loadCouple(page);
  await page.getByLabel('Dependants').fill('3');
  await page.getByRole('link', { name: 'Lender rules', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lender rules' })).toBeVisible();
  await page.getByRole('link', { name: 'Calculator' }).click();
  await expect(page.getByLabel('Dependants')).toHaveValue('3');
  await expect(page.getByRole('heading', { name: /\$935,000/ })).toBeVisible();
});

test('asks for a new calculation when the lender rules changed during the visit', async ({ page }) => {
  await loadCouple(page);
  await page.getByRole('link', { name: 'Lender rules', exact: true }).click();
  await expect(page.getByText('5.89%', { exact: true })).toBeVisible();
  await page.route('**/api/lenders', async (route) => {
    const rules = (await (await route.fetch()).json()) as object;
    return route.fulfill({ json: { ...rules, rulesVersion: 'edited-meanwhile' } });
  });
  await page.getByRole('link', { name: 'Calculator' }).click();
  await expect(page.getByText('Lender rules have changed since this was calculated.')).toBeVisible();
  await expect(save(page)).toBeDisabled();
});

test('explains a household with little or no capacity', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Single parent on a tight budget' }).click();
  await expect(page.getByRole('heading', { name: /\$6,000/ })).toBeVisible();
  await page.getByRole('button', { name: 'Show working for Lender A' }).click();
  await expect(page.getByRole('region', { name: /How Lender A/ })).toContainText(
    'No money is left each month',
  );
  await expect(page.getByRole('region', { name: /How Lender A/ })).toContainText('−$150');

  await page.getByRole('textbox', { name: 'Net income' }).fill('0');
  await calculateAgain(page).click();
  await expect(page.getByText('No lender can offer a loan with these details.')).toBeVisible();
  await expect(page.getByText(/highest$/i)).toHaveCount(0);
});

test('keeps the form when the calculator is unreachable', async ({ page }) => {
  await loadCouple(page);
  await page.route('**/api/calculations', (route) => route.abort());
  await page.getByRole('textbox', { name: 'Net income' }).fill('9000');
  await calculateAgain(page).click();
  await expect(page.getByText('The calculator can’t be reached.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Net income' })).toHaveValue('9,000');
  await page.unroute('**/api/calculations');
  await calculateAgain(page).click();
  await expect(page.getByText('You changed the details below.')).toBeHidden();
});

test('says so when the server is slow to wake', async ({ page }) => {
  await page.route('**/api/health', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    await route.continue();
  });
  await page.goto('/');
  await expect(page.getByText('The calculator is starting up.')).toBeVisible();
  await expect(page.getByText('The calculator is starting up.')).toBeHidden();
});

// Seen on the live site: while the free host woke up, it answered 502 instead of waiting.
test('keeps trying by itself while the host answers for a sleeping server', async ({ page }) => {
  const wakesAt = Date.now() + 5_000;
  await page.route('**/api/**', (route) =>
    Date.now() < wakesAt
      ? route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>502</h1>' })
      : route.continue(),
  );
  await page.goto('/');
  await page.getByRole('button', { name: COUPLE }).click();
  await expect(page.getByText('The calculator is starting up.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /borrow up to \$935,000/ })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('The calculator is starting up.')).toBeHidden();
  await expect(page.getByText(/isn’t answering|can’t be reached/)).toHaveCount(0);
});

for (const width of [360, 640, 768, 1024, 1280, 1366, 1536]) {
  test(`shows every amount in full at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loadCouple(page);
    await page.getByRole('textbox', { name: 'Gross income' }).fill('1,160,000');
    const cutOff = await page
      .getByRole('textbox')
      .evaluateAll((boxes) =>
        boxes.filter((box) => box.scrollWidth > box.clientWidth + 1).map((box) => box.id),
      );
    expect(cutOff.filter((id) => id !== 'question')).toEqual([]);
  });
}

test.describe('on a 360px phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('shows all three amounts together without sideways scrolling', { tag: '@smoke' }, async ({ page }) => {
    await loadCouple(page);
    const amounts = page.getByRole('listitem').getByText(/^\$9\d\d,000$/);
    await expect(amounts).toHaveText(['$935,000', '$926,000', '$935,000']);
    for (const amount of await amounts.all()) await expect(amount).toBeInViewport();
    await page.getByRole('button', { name: 'Show working for Lender B' }).click();
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  });
});

for (const width of [360, 1280]) {
  test(`has no detectable accessibility problems at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Calculate' }).click();
    await expect(page.getByText('details need fixing')).toBeVisible();
    expect(await problems(page)).toEqual([]);

    await loadCouple(page);
    await page.getByRole('button', { name: 'Show working for Lender A' }).click();
    await page.getByRole('textbox', { name: 'Net income' }).fill('9000');
    expect(await problems(page)).toEqual([]);

    await page.getByRole('button', { name: 'Saved scenarios' }).click();
    await expect(page.getByText('Nothing saved yet.')).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });
}

test('a payslip amount with cents counts as the same amount', async ({ page }) => {
  await loadCouple(page);
  await page.getByRole('textbox', { name: 'Net income' }).fill('$12,800.00');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('textbox', { name: 'Loan repayments' }).fill('650.50');
  await expect(page.getByText('Calculate again before saving')).toBeVisible();
  await page.getByRole('button', { name: 'Calculate again' }).last().click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await expect(page.getByText('Calculate again before saving')).toBeHidden();
});

test('asks about an amount that could be read two ways', async ({ page }) => {
  await loadCouple(page);
  const repayments = page.getByRole('textbox', { name: 'Loan repayments' });
  await repayments.fill('650,50');
  await repayments.blur();
  await expect(repayments).toHaveValue('650,50');
  await page.getByRole('button', { name: 'Calculate again' }).last().click();
  await expect(repayments).toHaveAttribute('aria-invalid', 'true');
});

test('a save survives a slow first answer', async ({ page }) => {
  await page.route('**/api/assistant/questions', async (route) => {
    await page.getByText(/^Saved \d/).waitFor();
    const response = await route.fetch();
    await route.fulfill({ response });
  });
  await loadCouple(page);
  await page.getByLabel('Your question').fill('Why does Lender B offer less?');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Running the calculator')).toBeHidden({ timeout: 25_000 });
  await page.getByRole('button', { name: 'Saved scenarios' }).click();
  await expect(page.getByRole('dialog').getByText('Nothing saved yet')).toBeHidden();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
});

test('compares two saved scenarios side by side, on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await loadCouple(page);
  await page.getByLabel('Scenario name').fill('As they are');
  await save(page).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();
  await page.getByLabel('Credit card limits').fill('5000');
  await calculateAgain(page).click();
  await expect(page.getByRole('heading', { name: /\$973,000/ })).toBeVisible();
  await page.getByLabel('Scenario name').fill('Cards cut');
  await page.getByRole('button', { name: 'Save as new' }).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();

  await page.getByRole('button', { name: 'Saved scenarios' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Compare two' }).click();
  await expect(dialog.getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /As they are/ }).check();
  await dialog.getByRole('checkbox', { name: /Cards cut/ }).check();
  await dialog.getByRole('button', { name: 'Compare', exact: true }).click();

  await expect(dialog.getByRole('heading', { name: 'As they are and Cards cut' })).toBeFocused();
  const amounts = dialog.getByRole('table', { name: 'Maximum borrowing' });
  await expect(amounts.getByRole('row', { name: '$926,000 $973,000 +$47,000' })).toBeVisible();
  await expect(amounts.getByRole('row', { name: '$935,000 $973,000 +$38,000' })).toBeVisible();
  const details = dialog.getByRole('table', { name: 'Client details that differ' });
  await expect(details.getByRole('row', { name: '$15,000 $5,000' })).toBeVisible();
  const widths = await dialog.evaluate((element) => [element.scrollWidth, element.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  expect(await problems(page)).toEqual([]);
});

test('points out unlikely income without stopping the estimate', async ({ page }) => {
  await loadCouple(page);
  const warning = page.getByText(/^Take-home pay adds up to \$600,000 a year/);
  await expect(warning).toHaveCount(0);
  await page.getByLabel('Net income', { exact: true }).fill('50000');
  await calculateAgain(page).click();
  await expect(warning).toBeVisible();
  await expect(page.getByRole('heading', { name: /borrow up to/ })).toBeVisible();
});
