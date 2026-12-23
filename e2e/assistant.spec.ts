import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import type { AskRequest, AskResponse, CalculationResponse } from '../apps/api/src/contracts.ts';

// The AI is replaced here, so these check our page and not a model. The figures
// still come from the real API. `npm run eval` tests real models.
const QUESTIONS = '**/api/assistant/questions';
const panel = (page: Page) => page.getByRole('region', { name: 'Ask about this scenario' });

async function loadCouple(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Couple with two children' }).click();
  await expect(page.getByRole('heading', { name: /borrow up to \$935,000/ })).toBeVisible();
}

async function ask(page: Page, question: string) {
  await page.getByLabel('Your question').fill(question);
  await page.keyboard.press('Enter');
}

/** Answers as if the question had set card limits to $5,000. */
async function answerWithSmallerCards(page: Page, waitFor: Promise<void> = Promise.resolve()) {
  await page.route(QUESTIONS, async (route) => {
    const { question, inputs } = route.request().postDataJSON() as AskRequest;
    const calculate = async (data: object) =>
      (await (await page.request.post('/api/calculations', { data })).json()) as CalculationResponse;
    const before = await calculate(inputs);
    const variant = await calculate({ ...inputs, cardLimits: '5000' });
    const answer: AskResponse = {
      kind: 'what_if',
      answer: ['Credit card limits go from $15,000 to $5,000.'],
      notes: [],
      changes: [{ field: 'cardLimits', from: '15000', to: '5000' }],
      lenders: variant.results.map((result, index) => ({
        ...result,
        change: String(Number(result.maximum) - Number(before.results[index]!.maximum)),
      })),
      variant,
      highestChange: '38000',
      experiments: [],
      targets: [],
      next: { question, answered: true, inputs: variant.inputs },
      suggestions: [],
      trace: {
        tool: 'calculate_borrowing_power',
        provider: 'Test',
        model: 'scripted',
        promptVersion: 'test',
        attempts: 1,
        durationMs: 900,
      },
    };
    await waitFor;
    await route.fulfill({ json: answer }).catch(() => undefined); // the page may have cancelled it
  });
}

test('answers with figures, and applies a change only when asked to', async ({ page }) => {
  await answerWithSmallerCards(page);
  await loadCouple(page);
  await ask(page, 'What if card limits dropped to $5,000?');
  await expect(
    panel(page)
      .getByRole('listitem')
      .filter({ hasText: /^Lender B/ }),
  ).toHaveText(/Monthly budget \(servicing\)\$973,000\+\$47,000/);
  await expect(page.getByRole('heading', { name: /\$935,000/ })).toBeVisible();
  await expect(page.getByLabel('Credit card limits')).toHaveValue('15,000');

  await page.getByRole('button', { name: 'Use these details' }).click();
  await expect(page.getByRole('heading', { name: /\$973,000/ })).toBeFocused();
  await expect(page.getByLabel('Credit card limits')).toHaveValue('5,000');
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('The results on screen changed here.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use these details' })).toHaveCount(0);
});

test('says so when the AI service is busy and the answer takes longer', async ({ page }) => {
  let finish = () => {};
  await answerWithSmallerCards(page, new Promise<void>((resolve) => (finish = resolve)));
  await loadCouple(page);
  await ask(page, 'What if card limits dropped to $5,000?');
  await expect(panel(page).getByText('Running the calculator…')).toBeVisible();
  await expect(panel(page).getByText('The free AI service is busy. Still trying…')).toBeVisible();
  finish();
  await expect(page.getByRole('button', { name: 'Use these details' })).toBeVisible();
});

test('sends the last question along, so that a follow-up continues from it', async ({ page }) => {
  await answerWithSmallerCards(page);
  await loadCouple(page);
  const sent = async (question: string) => {
    const request = page.waitForRequest(QUESTIONS);
    await ask(page, question);
    const { previous } = (await request).postDataJSON() as AskRequest;
    await expect(panel(page).getByText('Running the calculator')).toHaveCount(0);
    return previous;
  };
  expect(await sent('What if card limits dropped to $5,000?')).toBeUndefined();
  expect(await sent('And for Lender B?')).toMatchObject({
    question: 'What if card limits dropped to $5,000?',
    answered: true,
    inputs: { cardLimits: '5000' },
  });
  // A new client starts a new conversation.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'New' }).click();
  await page.getByRole('button', { name: 'Single parent on a tight budget' }).click();
  await expect(page.getByRole('heading', { name: /\$6,000/ })).toBeVisible();
  expect(await sent('Why?')).toBeUndefined();
});

test('shows what each lender would need for a target loan', async ({ page }) => {
  await page.route(QUESTIONS, (route) => {
    const { question, inputs } = route.request().postDataJSON() as AskRequest;
    const need = (field: 'netMonthly' | 'grossAnnual', current: string, needed: string, change: string) => ({
      field,
      current,
      needed,
      change: change === '0' ? null : change,
      isEnough: change === '0',
    });
    const answer: AskResponse = {
      kind: 'target',
      answer: ['No lender offers $1,000,000 now. Here is what each one would need.'],
      notes: [],
      changes: [],
      lenders: [],
      variant: null,
      highestChange: null,
      experiments: [],
      targets: [
        {
          lenderKey: 'B',
          lenderName: 'Lender B',
          reachesNow: false,
          needs: [need('netMonthly', '12800', '13388', '588'), need('grossAnnual', '160000', '146429', '0')],
        },
      ],
      next: { question, answered: true, inputs },
      suggestions: [],
      trace: {
        tool: 'calculate_borrowing_power',
        provider: 'Test',
        model: 'scripted',
        promptVersion: 'test',
        attempts: 1,
        durationMs: 900,
      },
    };
    return route.fulfill({ json: answer });
  });
  await loadCouple(page);
  await page.getByRole('button', { name: 'What must they earn to borrow $1,000,000?' }).click();
  const needs = page.getByRole('list', { name: 'What each lender would need' });
  await expect(needs).toContainText('Net incomeAt least $13,388 a month+$588');
  await expect(needs).toContainText('Gross income$160,000 a yearAlready enough');
});

test('keeps an answer usable after saving, because the results are the same', async ({ page }) => {
  await answerWithSmallerCards(page);
  await loadCouple(page);
  await ask(page, 'What if card limits dropped to $5,000?');
  await expect(page.getByRole('button', { name: 'Use these details' })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/^Saved /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use these details' })).toBeEnabled();
  await expect(page.getByText('The results on screen changed here.')).toHaveCount(0);
});

test('calculates in browsers without AbortSignal.any', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(AbortSignal, 'any'));
  await loadCouple(page);
});

test('keeps the question and the calculator when the assistant is down', async ({ page }) => {
  const message = 'The assistant is unavailable right now.';
  await page.route(QUESTIONS, (route) =>
    route.fulfill({ status: 503, json: { code: 'assistant_unavailable', message } }),
  );
  await loadCouple(page);
  await ask(page, 'Why does Lender B offer less?');
  await expect(panel(page).getByText(message)).toBeVisible();
  await expect(page.getByLabel('Your question')).toHaveValue('Why does Lender B offer less?');
  await page.getByLabel('Credit card limits').fill('5000');
  await page.getByRole('button', { name: 'Calculate again' }).last().click();
  await expect(page.getByRole('heading', { name: /\$973,000/ })).toBeVisible();
});

test('waits for a new calculation after the details change', async ({ page }) => {
  await loadCouple(page);
  await page.getByRole('textbox', { name: 'Net income' }).fill('9000');
  await expect(panel(page).getByText('Calculate again to ask about the new details.')).toBeVisible();
  await page.getByLabel('Your question').fill('Why?');
  await expect(panel(page).getByRole('button', { name: 'Ask', exact: true })).toBeDisabled();
});

test('drops an answer that arrives after another client is loaded', async ({ page }) => {
  let release = () => {};
  await answerWithSmallerCards(page, new Promise((resolve) => (release = resolve)));
  await loadCouple(page);
  await ask(page, 'What if card limits dropped to $5,000?');
  await expect(panel(page).getByText('Running the calculator')).toBeVisible();
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'New' }).click();
  await page.getByRole('button', { name: 'Single parent on a tight budget' }).click();
  await expect(page.getByRole('heading', { name: /\$6,000/ })).toBeVisible();
  release();
  await expect(panel(page).getByText('Get the reason behind an amount')).toBeVisible();
  await expect(page.getByText('$973,000')).toHaveCount(0);
});

for (const width of [360, 1440]) {
  test(`has no detectable accessibility problems in the panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await answerWithSmallerCards(page);
    await loadCouple(page);
    await ask(page, 'What if card limits dropped to $5,000?');
    await panel(page).getByText('How this was checked').click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 120)}`)),
    ).toEqual([]);
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  });
}

test('gets a real answer from the deployed assistant', { tag: '@live-ai' }, async ({ page }) => {
  test.skip(!process.env.BASE_URL, 'Uses a real AI provider, so it runs only against a deployed site');
  await loadCouple(page);
  await ask(page, 'What if card limits dropped to $5,000?');
  await expect(
    panel(page)
      .getByRole('listitem')
      .filter({ hasText: /^Lender B/ }),
  ).toHaveText(/\$973,000\+\$47,000/, {
    timeout: 25_000,
  });
});
