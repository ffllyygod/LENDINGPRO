import { expect, test } from '@playwright/test';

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
