import { expect, test } from '@playwright/test';
import type { CalculationResponse } from '../apps/api/src/contracts.ts';

test('prints one page for the client with every lender\u2019s working', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Couple with two children' }).click();
  await expect(page.getByRole('heading', { name: /borrow up to \$935,000/ })).toBeVisible();
  const report = page.getByRole('article');
  await expect(report).toBeHidden();

  // The real button, with the browser's print window replaced.
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed-as', document.title);
  });
  await page.getByRole('button', { name: 'Print or save PDF' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed-as', 'Couple with two children');

  await page.emulateMedia({ media: 'print' });
  await expect(report.getByRole('row', { name: /Maximum borrowing/ })).toHaveText(
    'Maximum borrowing$935,000$926,000$935,000',
  );
  await expect(report.getByRole('row', { name: /Left each month/ })).toContainText('$7,380');
  await expect(report.getByText('not a loan approval')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden();

  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test('keeps every amount readable with many lenders', async ({ page }) => {
  // The real comparison, repeated until there are nine lenders.
  await page.route('**/api/calculations', async (route) => {
    const response = await route.fetch();
    const calculation = (await response.json()) as CalculationResponse;
    const results = [1, 2, 3].flatMap((copy) =>
      calculation.results.map((result) => ({
        ...result,
        lenderKey: `${result.lenderKey}${copy}`,
        lenderName: `${result.lenderName} number ${copy}`,
      })),
    );
    await route.fulfill({ json: { ...calculation, results, leaderKeys: ['A1'] } });
  });
  await page.setViewportSize({ width: 673, height: 1000 }); // the printable width of A4
  await page.goto('/');
  await page.getByRole('button', { name: 'Couple with two children' }).click();
  await expect(page.getByRole('heading', { name: /borrow up to/ })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const report = page.getByRole('article');
  await expect(report.getByRole('table')).toHaveCount(3);
  await expect(report.getByRole('columnheader', { name: /number/ })).toHaveCount(9);
  const overflowing = await report
    .locator('td, th')
    .evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).length);
  expect(overflowing).toBe(0);
});

test('marks old results when printed with the keyboard shortcut', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Single parent on a tight budget' }).click();
  await expect(page.getByRole('heading', { name: /borrow up to \$6,000/ })).toBeVisible();
  const report = page.getByRole('article');
  await page.emulateMedia({ media: 'print' });
  await expect(report).toContainText('Dependants1Net income');
  await expect(report.getByText('Out of date')).toHaveCount(0);

  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('Credit card limits').fill('9,000');
  await page.emulateMedia({ media: 'print' });
  await expect(report.getByText(/^Out of date/)).toBeVisible();
});
