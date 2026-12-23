import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUESTIONS_PER_SESSION } from '../src/assistant/assistant.service.ts';
import { MAX_ATTEMPTS } from '../src/assistant/provider-router.ts';
import type { AskResponse, CalculationResponse, PreviousQuestion } from '../src/contracts.ts';
import type { PrismaService } from '../src/prisma/prisma.service.ts';
import { createApp, seed } from './app.ts';
import { CASE_2 } from './fixtures.ts';

// These test our handling with a scripted model. They say nothing about how well
// a real model chooses. `npm run eval` measures that.
const ORIGIN = 'http://localhost:3000';
let app: NestExpressApplication;
let prisma: PrismaService;
let rulesVersion: string;
let sent: { url: string; body: string }[];

type Call = { name: string; arguments: unknown };
const modelCalls = (...calls: Call[]) =>
  Response.json({
    model: 'scripted',
    choices: [
      {
        message: {
          content: 'The model says $9,999,999.',
          tool_calls: calls.map(({ name, arguments: args }) => ({
            function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
          })),
        },
      },
    ],
  });
const calculate = (args: object): Call => ({ name: 'calculate_borrowing_power', arguments: args });
const respondWith = (make: () => Response | Promise<Response>) =>
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    sent.push({ url, body: init.body as string });
    return Promise.resolve(make());
  });

const ask = (
  question: string,
  options: { cookie?: string; body?: object; server?: NestExpressApplication } = {},
) => {
  const server = (options.server ?? app).getHttpServer();
  const call = request(server).post('/api/assistant/questions').set('Origin', ORIGIN);
  if (options.cookie) call.set('Cookie', options.cookie);
  return call.send({ question, inputs: CASE_2, rulesVersion, ...options.body });
};

beforeAll(async () => {
  seed();
  ({ app, prisma } = await createApp());
  const calculated = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2);
  rulesVersion = (calculated.body as CalculationResponse).rulesVersion;
});
afterAll(() => app.close());
beforeEach(() => void (sent = []));
afterEach(() => vi.unstubAllGlobals());

describe('POST /api/assistant/questions', () => {
  it('answers a what-if from the calculator, never from model text', async () => {
    respondWith(() =>
      modelCalls(
        calculate({
          question_type: 'test_change',
          changes: [{ field: 'cardLimits', operation: 'set', value: 5000, quote: 'card limits to $5,000' }],
        }),
      ),
    );
    const response = await ask('Reduce total card limits to $5,000. How much does each maximum change?');
    const body = response.body as AskResponse;
    expect(response.status).toBe(200);
    expect(body.lenders.map(({ lenderKey, maximum, change }) => [lenderKey, maximum, change])).toEqual([
      ['A', '935000.00', '0.00'],
      ['B', '973000.00', '47000.00'],
      ['C', '935000.00', '0.00'],
    ]);
    expect(body).toMatchObject({
      kind: 'what_if',
      highestChange: '38000.00',
      trace: { tool: 'calculate_borrowing_power' },
    });
    expect(JSON.stringify(body)).not.toContain('9,999,999');
  });

  describe('after another question', () => {
    const cardChange = {
      question_type: 'test_change',
      changes: [{ field: 'cardLimits', operation: 'set', value: 5000, quote: 'card limits to $5,000' }],
    };
    const first = 'Reduce card limits to $5,000';
    const askSecond = async (question: string, args: object) => {
      respondWith(() => modelCalls(calculate(cardChange)));
      const { next: previous } = (await ask(first).set('X-Forwarded-For', '203.0.113.151'))
        .body as AskResponse;
      respondWith(() => modelCalls(calculate(args)));
      return (await ask(question, { body: { previous } }).set('X-Forwarded-For', '203.0.113.151'))
        .body as AskResponse;
    };

    it('continues from the last answer and says so', async () => {
      const body = await askSecond('And what about just Lender B?', {
        question_type: 'test_change',
        follows_on: true,
        lenders: ['Lender B'],
      });
      expect(body.changes).toEqual([{ field: 'cardLimits', from: '15000', to: '5000' }]);
      expect(body.answer.join(' ')).toContain('Lender B gains $47,000, to $973,000.');
      expect(body.notes).toContain('This keeps the change from your earlier question.');
      expect(sent.at(-1)!.body).toContain('Previous question (answered): Reduce card limits to $5,000');
    });

    it('starts again from the screen for a new question, and says so', async () => {
      const body = await askSecond('Why does Lender B offer less?', { question_type: 'explain_result' });
      expect(body).toMatchObject({ kind: 'explain', changes: [], variant: null });
      expect(body.notes.join(' ')).toContain('without the change from your last question');
    });

    // Seen on the live site, with two of the brief's own questions in a row.
    it('starts again for a complete question that the model calls a follow-up', async () => {
      const rentChange = {
        question_type: 'test_change',
        follows_on: true,
        changes: [{ field: 'rentMonthly', operation: 'set', value: 2900, quote: 'rent was $2,900 a month' }],
      };
      const fresh = await askSecond('What if rent was $2,900 a month?', rentChange);
      expect(fresh.changes).toEqual([{ field: 'rentMonthly', from: '2400', to: '2900' }]);
      expect(fresh.notes.join(' ')).toContain('without the change from your last question');

      const added = await askSecond('What if rent was $2,900 a month as well?', rentChange);
      expect(added.changes.map(({ field }) => field)).toEqual(['rentMonthly', 'cardLimits']);
    });

    it('answers about the screen once the change was put there', async () => {
      respondWith(() => modelCalls(calculate(cardChange)));
      const { next: previous } = (await ask(first).set('X-Forwarded-For', '203.0.113.153'))
        .body as AskResponse;
      respondWith(() =>
        modelCalls(calculate({ question_type: 'test_change', follows_on: true, lenders: ['Lender B'] })),
      );
      const response = await ask('And for Lender B?', { body: { previous, inputs: previous.inputs } }).set(
        'X-Forwarded-For',
        '203.0.113.153',
      );
      const body = response.body as AskResponse;
      expect(body).toMatchObject({ kind: 'explain', changes: [] });
      expect(body.answer.join(' ')).toContain('$973,000');
    });

    it('remembers what a chain of follow-ups is about', async () => {
      const forLender = async (question: string, name: string, previous?: PreviousQuestion) => {
        const args = { question_type: 'work_backwards', target_loan: 1_000_000, lenders: [name] };
        respondWith(() => modelCalls(calculate({ ...args, follows_on: Boolean(previous) })));
        const call = ask(question, previous ? { body: { previous } } : {});
        return (await call.set('X-Forwarded-For', '203.0.113.154')).body as AskResponse;
      };
      const start = await forLender('What must they earn to borrow $1 million from Lender A?', 'Lender A');
      const second = await forLender('And for Lender B?', 'Lender B', start.next);
      const third = await forLender('And for Lender C?', 'Lender C', second.next);
      expect(third).toMatchObject({ kind: 'target', targets: [{ lenderName: 'Lender C' }] });
      expect(third.next.earlier).toContain('$1 million');
      expect(sent.at(-1)!.body).toContain('Earlier questions (answered): What must they earn');
    });

    it('keeps a question and the replies to it together until it is answered', async () => {
      const say = async (question: string, reason: string, previous?: PreviousQuestion) => {
        const follows_on = Boolean(previous);
        respondWith(() => modelCalls({ name: 'respond_without_numbers', arguments: { reason, follows_on } }));
        const call = ask(question, previous ? { body: { previous } } : {});
        return ((await call.set('X-Forwarded-For', '203.0.113.155')).body as AskResponse).next;
      };
      const asked = await say('What if they earned $1,000 more?', 'income_type_unclear');
      expect(asked).toMatchObject({ answered: false, inputs: CASE_2 });
      const still = await say('A month', 'income_type_unclear', asked);
      expect(still.question).toBe('What if they earned $1,000 more?\nA month');
      expect(still.earlier).toBeUndefined();
      // A new question leaves the old one behind.
      const moved = { ...still, inputs: { ...CASE_2, cardLimits: '0' } };
      const args = { reason: 'household_unclear', follows_on: false };
      respondWith(() => modelCalls({ name: 'respond_without_numbers', arguments: args }));
      const response = await ask('What if they divorced?', { body: { previous: moved } }).set(
        'X-Forwarded-For',
        '203.0.113.155',
      );
      expect((response.body as AskResponse).next).toEqual({
        question: 'What if they divorced?',
        answered: false,
        inputs: CASE_2,
      });
    });

    it('checks the earlier details like any other input', async () => {
      const previous = { question: first, answered: true, inputs: { ...CASE_2, netMonthly: '-1' } };
      const response = await ask('And for B?', { body: { previous } }).set(
        'X-Forwarded-For',
        '203.0.113.152',
      );
      expect([response.status, (response.body as { code: string }).code]).toEqual([400, 'invalid_input']);
    });
  });

  it('works backwards from a loan amount', async () => {
    const args = { question_type: 'work_backwards', target_loan: 1_000_000, lenders: ['Lender B'] };
    respondWith(() => modelCalls(calculate(args)));
    const body = (
      await ask('What must they earn to borrow $1 million from Lender B?').set(
        'X-Forwarded-For',
        '203.0.113.152',
      )
    ).body as AskResponse;
    expect(body.answer).toEqual([
      'For $1,000,000 from Lender B, net income must be at least $13,388 a month, $588 more than now, and gross income of $160,000 a year is already enough.',
    ]);
    expect(body).toMatchObject({
      kind: 'target',
      variant: null,
      trace: { tool: 'calculate_borrowing_power' },
    });
    expect(body.targets[0]!.needs[0]).toEqual({
      field: 'netMonthly',
      current: '12800',
      isEnough: false,
      needed: '13388',
      change: '588',
    });
  });

  it('sends the provider the question and lender names, but no client figures', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    await ask('Why does Lender B offer less?', { body: { inputs: { ...CASE_2, netMonthly: '12345.67' } } });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toContain('Why does Lender B offer less?');
    expect(sent[0]!.body).not.toMatch(/12345|160000|lp_session|test-key/);
  });

  it('saves nothing, whatever is asked', async () => {
    const before = await prisma.scenario.count();
    respondWith(() => modelCalls({ name: 'save_scenario', arguments: {} }));
    expect((await ask('Save this scenario')).body).toMatchObject({ code: 'answer_unverified' });
    expect(await prisma.scenario.count()).toBe(before);
  });

  it('declines advice even if the model tries to calculate', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    const response = await ask('Should my client buy this property and take lender A?');
    expect(response.body).toMatchObject({ kind: 'decline', lenders: [], variant: null });
  });

  it('asks which lender is meant instead of ignoring an unknown one', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    expect((await ask('Why is Lender Z so low?')).body).toMatchObject({ kind: 'clarify', lenders: [] });
  });

  it('asks for one thing at a time when the model makes several calls', async () => {
    respondWith(() =>
      modelCalls(
        calculate({ question_type: 'explain_result' }),
        calculate({ question_type: 'explain_result' }),
      ),
    );
    expect((await ask('Explain A. Explain B.')).body).toMatchObject({ kind: 'clarify' });
  });

  it('uses a fourth lender without a code change', async () => {
    const rule = await prisma.lender.findFirstOrThrow({ where: { key: 'A' } });
    await prisma.lender.create({ data: { ...rule, key: 'D', name: 'Lender D', sortOrder: 99 } });
    try {
      const calculated = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2);
      respondWith(() => modelCalls(calculate({ question_type: 'explain_result', lenders: ['Lender D'] })));
      const response = await ask('Why does Lender D offer this?', {
        body: { rulesVersion: (calculated.body as CalculationResponse).rulesVersion },
      });
      expect((response.body as AskResponse).lenders.map((lender) => lender.lenderKey)).toEqual([
        'A',
        'B',
        'C',
        'D',
      ]);
    } finally {
      await prisma.lender.delete({ where: { key: 'D' } });
    }
  });

  describe('with renamed lenders', () => {
    const rename = (key: string, name: string) => prisma.lender.update({ where: { key }, data: { name } });
    const askNow = async (question: string) => {
      const calculated = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2);
      const version = (calculated.body as CalculationResponse).rulesVersion;
      return (await ask(question, { body: { rulesVersion: version } })).body as AskResponse;
    };
    afterEach(async () => {
      await prisma.lender.deleteMany();
      seed();
    });

    it('goes by the name on screen, even when internal keys are swapped', async () => {
      await rename('A', 'Lender X');
      await rename('B', 'Lender A');
      await rename('A', 'Lender B');
      respondWith(() => modelCalls(calculate({ question_type: 'explain_result', lenders: ['Lender B'] })));
      const { answer } = await askNow('Why is Lender B lower?');
      // The lender now called B has A's rules, so DTI limits it.
      expect(answer.join(' ')).toMatch(/Lender B is limited by debt-to-income \(DTI\): 6 times/);
      expect(sent[0]!.body).not.toMatch(/\(key /);
    });

    it('does not read a lender name as an unknown lender or an amount', async () => {
      await rename('A', 'Bank 24');
      await rename('B', 'Lender B Plus');
      respondWith(() =>
        modelCalls(calculate({ question_type: 'explain_result', lenders: ['Lender B Plus'] })),
      );
      expect((await askNow('Why is Lender B Plus lower?')).kind).toBe('explain');
      const changes = [
        // The model sees the real name, so its quote can contain it.
        {
          field: 'cardLimits',
          operation: 'set',
          value: 5000,
          quote: 'card limits dropped to $5,000 for Bank 24',
        },
      ];
      respondWith(() => modelCalls(calculate({ question_type: 'test_change', changes })));
      expect((await askNow('What if card limits dropped to $5,000 for Bank 24?')).kind).toBe('what_if');
    });
  });
});

describe('questions in a broker’s own words', () => {
  // Its own app, because these would use up the shared outbound limit.
  let ownApp: NestExpressApplication;
  beforeAll(async () => void ({ app: ownApp } = await createApp()));
  afterAll(() => ownApp.close());

  it('works out what they should earn, which is not advice', async () => {
    respondWith(() =>
      modelCalls(calculate({ question_type: 'work_backwards', target_loan: 1_000_000, solve_for: 'income' })),
    );
    const response = await ask('What should their income be to borrow $1 million?', { server: ownApp });
    expect(response.body).toMatchObject({ kind: 'target' });
  });

  it('says what it can work backwards to, instead of answering about income', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'work_backwards', target_loan: 900_000 })));
    const response = await ask('How many children could they have and still borrow $900,000?', {
      server: ownApp,
    });
    expect(response.body).toMatchObject({ kind: 'clarify', targets: [] });
    expect((response.body as AskResponse).answer[0]).toContain(
      'income, rent, living expenses or card limits',
    );
  });

  it('explains that a deposit is not part of the calculation', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result', target_loan: 1_100_000 })));
    const response = await ask('They have a $200,000 deposit. Can they buy a $1.1 million house?', {
      server: ownApp,
    });
    expect(response.body).toMatchObject({ kind: 'decline', lenders: [], next: { answered: true } });
    expect((response.body as AskResponse).answer[0]).toContain('deposit');
  });

  it('answers a what-if about the repayment with the repayment', async () => {
    const quote = 'the loan term was 25 years';
    const changes = [{ field: 'termYears', operation: 'set', value: 25, quote }];
    respondWith(() =>
      modelCalls(calculate({ question_type: 'test_change', lenders: ['Lender B'], changes })),
    );
    const response = await ask(`How much would the monthly repayment with Lender B change if ${quote}?`, {
      server: ownApp,
    });
    expect((response.body as AskResponse).answer[1]).toContain('from $5,486.52 to $5,655.46 a month');
  });

  // The real model repeated an earlier change with a new question.
  it.each<[string, object, object]>([
    [
      'What if card limits dropped to $5,000?',
      { cardLimits: '5000' },
      {
        changes: [
          { field: 'cardLimits', operation: 'set', value: 5000, quote: 'card limits dropped to $5,000' },
        ],
      },
    ],
    [
      'What if they paid off the car loan?',
      { repaymentsMonthly: '0', loanBalances: '0' },
      { pay_off_existing_loans: true },
    ],
    ['What if they applied as a single person?', { applicantType: 'single' }, { applicant_type: 'single' }],
  ])('ignores a change that the model repeats from "%s"', async (before, patch, repeated) => {
    const args = { question_type: 'work_backwards', follows_on: true, target_loan: 1_000_000, ...repeated };
    respondWith(() => modelCalls(calculate(args)));
    const previous = { question: before, answered: true, inputs: { ...CASE_2, ...patch } };
    const response = await ask('What must they earn to borrow $1 million?', {
      server: ownApp,
      body: { previous },
    });
    const body = response.body as AskResponse;
    expect(body.changes).toEqual([]);
    expect(body.targets.find(({ lenderKey }) => lenderKey === 'B')?.needs[0]?.needed).toBe('13388');
    expect(body.notes.join(' ')).toContain('without the change from your last question');
  });

  // Seen on the live site: the model called a new question a follow-up, and
  // the reply was about a number from the question before it.
  it('answers a complete question even when the last one was never settled', async () => {
    const previous = {
      question: 'Can they borrow $1.1m with 20% saved?',
      answered: false,
      inputs: CASE_2,
    };
    const answerTo = async (question: string) => {
      respondWith(() => modelCalls(calculate({ question_type: 'explain_result', follows_on: true })));
      const call = ask(question, { server: ownApp, body: { previous } });
      return (await call).body as AskResponse;
    };
    const complete = 'Which matters more here, the rent haircut or the living expense floor?';
    expect(await answerTo(complete)).toMatchObject({
      kind: 'explain',
      next: { question: complete, answered: true },
    });
    // A reply still has to settle what was asked.
    expect(await answerTo('Yes please')).toMatchObject({ kind: 'clarify' });
  });
});

describe('replies that are not a valid tool call', () => {
  // Fresh for each case, because the attempts would use up the shared outbound limit.
  let ownApp: NestExpressApplication;
  beforeEach(async () => void ({ app: ownApp } = await createApp()));
  afterEach(() => ownApp.close());

  it.each([
    ['no tool call', () => modelCalls()],
    ['an unknown tool', () => modelCalls({ name: 'run_sql', arguments: {} })],
    ['arguments that are not JSON', () => modelCalls(calculate('{oops' as unknown as object))],
    ['an unknown argument', () => modelCalls(calculate({ question_type: 'explain_result', maximum: 1 }))],
    ['an unknown lender', () => modelCalls(calculate({ question_type: 'explain_result', lenders: ['Z'] }))],
  ])('shows no figures after %s, and stops at the attempt limit', async (_name, reply) => {
    respondWith(reply);
    const response = await ask('Reduce card limits to $5,000', { server: ownApp });
    expect(response.status).toBe(502);
    expect(response.body).toEqual({ code: 'answer_unverified', message: expect.any(String) as string });
    expect(sent).toHaveLength(MAX_ATTEMPTS);
  });

  // A schema error here would spend four AI requests on a question with a simple answer.
  it.each([
    ['What if living expenses were -500?', -500, /can’t be negative/],
    ['What if living expenses were $99 trillion?', 99e12, /must be \$999,999,999\.99 or less/],
  ])('explains an impossible amount after one request: %s', async (question, value, expected) => {
    const changes = [{ field: 'livingMonthly', operation: 'set', value, quote: question }];
    respondWith(() => modelCalls(calculate({ question_type: 'test_change', changes })));
    const response = await ask(question, { server: ownApp });
    const body = response.body as AskResponse;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ kind: 'clarify', lenders: [], variant: null });
    expect(body.answer.join(' ')).toMatch(expected);
    expect(sent).toHaveLength(1);
  });
});

describe('requests that never reach a provider', () => {
  beforeEach(() => respondWith(() => modelCalls(calculate({ question_type: 'explain_result' }))));
  afterEach(() => expect(sent).toEqual([]));

  it.each([
    ['an empty question', { question: '  ' }, 400, 'invalid_input'],
    ['a very long question', { question: 'x'.repeat(1001) }, 400, 'invalid_input'],
    ['invalid client details', { inputs: { ...CASE_2, netMonthly: '-1' } }, 400, 'invalid_input'],
    ['an extra field', { owner: 'someone' }, 400, 'invalid_input'],
    ['results from older lender rules', { rulesVersion: 'old' }, 409, 'rules_changed'],
  ])('refuses %s', async (_name, body, status, code) => {
    const response = await ask('Why?', { body });
    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ code });
  });

  it('refuses another website', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/assistant/questions')
      .set('Origin', 'https://elsewhere.example')
      .send({ question: 'Why?', inputs: CASE_2, rulesVersion });
    expect(response.status).toBe(403);
  });
});

describe('limits and failures', () => {
  const newBrowser = async () => {
    const response = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2).expect(200);
    return response.headers['set-cookie']![0]!.split(';')[0]!;
  };

  // A slow first answer used to replace the session of a save made meanwhile, which hid that save.
  it('never starts or replaces a session', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    const response = await ask('Why?').set('X-Forwarded-For', '203.0.113.150');
    expect(response.status).toBe(200);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('allows one question at a time for each browser', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    const cookie = await newBrowser();
    let finish = () => {};
    respondWith(
      () =>
        new Promise(
          (resolve) => (finish = () => resolve(modelCalls(calculate({ question_type: 'explain_result' })))),
        ),
    );
    const first = ask('Why?', { cookie }).then((response) => response);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const second = await ask('Why?', { cookie });
    expect([second.status, (second.body as { code: string }).code]).toEqual([429, 'question_in_progress']);
    finish();
    expect((await first).status).toBe(200);
  });

  it('limits each browser, says when to retry, and sends nothing more', async () => {
    respondWith(() => modelCalls(calculate({ question_type: 'explain_result' })));
    const cookie = await newBrowser();
    for (let i = 0; i < QUESTIONS_PER_SESSION; i++) {
      await ask('Why?', { cookie }).set('X-Forwarded-For', `203.0.113.${i + 1}`);
    }
    const before = sent.length;
    const blocked = await ask('Why?', { cookie }).set('X-Forwarded-For', '203.0.113.99');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(sent).toHaveLength(before);
  });

  it('gives a clear message when every provider is down, and the calculator still works', async () => {
    respondWith(() => Response.json({ secret: 'provider text' }, { status: 503 }));
    const response = await ask('Why?').set('X-Forwarded-For', '203.0.113.200');
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ code: 'assistant_unavailable' });
    expect(JSON.stringify(response.body)).not.toContain('provider text');
    const calculated = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2);
    expect(calculated.body).toMatchObject({ highestMaximum: '935000.00' });
  });
});
