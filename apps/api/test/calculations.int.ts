import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError, CalculationResponse } from '../src/contracts.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';
import { createApp, seed } from './app.ts';
import { CASE_2, referenceRows } from './fixtures.ts';

let app: NestExpressApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await createApp());
});
afterAll(() => app.close());
beforeEach(async () => {
  await prisma.lender.deleteMany();
  seed();
});

const post = (body: unknown) =>
  request(app.getHttpServer())
    .post('/api/calculations')
    .send(body as object);
const calculate = async (body: unknown) => (await post(body).expect(200)).body as CalculationResponse;

describe('seed', () => {
  it('adds three lenders once and never overwrites a changed rule', async () => {
    await prisma.lender.update({ where: { key: 'A' }, data: { interestRateBp: 700 } });
    seed();
    expect(await prisma.lender.count()).toBe(3);
    expect((await prisma.lender.findUniqueOrThrow({ where: { key: 'A' } })).interestRateBp).toBe(700);
  });
});

describe('POST /api/calculations', () => {
  it('matches all nine reference rows using the seeded rules', async () => {
    for (const { inputs, lender, expected } of referenceRows()) {
      const { results } = await calculate(inputs);
      expect(results.find((result) => result.lenderKey === lender)).toMatchObject({
        maximum: Number(expected.maximum).toFixed(2),
        limit: expected.limit,
        monthlyRepayment: Number(expected.monthlyRepayment).toFixed(2),
      });
    }
  });

  it('gives the reference results for case 2 typed in other pay periods', async () => {
    // The same household: 153,600 a year is 12,800 a month, 150 a week is 650 a month, and so on.
    const { results, inputs } = await calculate({
      ...CASE_2,
      netMonthly: undefined,
      rentMonthly: undefined,
      livingMonthly: undefined,
      repaymentsMonthly: '1', // ignored, because the typed amount decides
      enteredAs: {
        netMonthly: { amount: '153600', per: 'year' },
        rentMonthly: { amount: '28800', per: 'year' },
        livingMonthly: { amount: '54000', per: 'year' },
        repaymentsMonthly: { amount: '150', per: 'week' },
      },
    });
    expect(results.map(({ maximum, monthlyRepayment }) => [maximum, monthlyRepayment])).toEqual([
      ['935000.00', '5660.01'],
      ['926000.00', '5486.52'],
      ['935000.00', '5781.30'],
    ]);
    expect(inputs).toMatchObject({
      ...CASE_2,
      enteredAs: { repaymentsMonthly: { amount: '150', per: 'week' } },
    });
    // Sending the result back, as saving and asking do, changes nothing.
    expect((await calculate(inputs)).inputs).toEqual(inputs);
  });

  it('includes a fourth lender as soon as its row exists', async () => {
    const before = await calculate(CASE_2);
    // Raw SQL on purpose: this is what "no code change" means.
    await prisma.$executeRaw`
      INSERT INTO lender (key, name, "sortOrder", "interestRateBp", "bufferBp", "rentShareBp", "cardCommitmentBp",
                          "minExpenseSingle", "minExpenseCouple", "minPerDependant", "maxDtiMultiple")
      VALUES ('D', 'Lender D', 4, 500, 200, 9000, 300, 2000, 3000, 500, 9)`;
    const after = await calculate(CASE_2);
    expect(after.results.map((result) => result.lenderKey)).toEqual(['A', 'B', 'C', 'D']);
    expect(after.leaderKeys).toEqual(['D']);
    expect(after.rulesVersion).not.toBe(before.rulesVersion);
  });

  it('returns field errors and ignores client-supplied results', async () => {
    const response = await post({ ...CASE_2, netMonthly: '-5', maximum: '9999999' }).expect(400);
    expect(response.body).toEqual({
      code: 'invalid_input',
      message: 'Check the highlighted fields and try again.',
      fields: expect.arrayContaining([
        { path: 'netMonthly', message: 'Net monthly income cannot be negative' },
        { path: 'maximum', message: 'Unknown field' },
      ]) as unknown,
    });
  });

  it('returns a safe error for malformed JSON', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/calculations')
      .set('Content-Type', 'application/json')
      .send('{"netMonthly":')
      .expect(400);
    expect((response.body as ApiError).code).toBe('invalid_request');
  });

  it('fails clearly when no lenders are configured', async () => {
    await prisma.lender.deleteMany();
    const response = await post(CASE_2).expect(503);
    expect((response.body as ApiError).code).toBe('lender_rules_missing');
  });

  it.each([undefined, [], 'text'])('asks for a JSON object when sent %j', async (body) => {
    const response = await post(body).expect(400);
    expect(response.body).toEqual({ code: 'invalid_request', message: 'Send a JSON object.' });
  });

  it('keeps a client mistake as a 4xx error', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/calculations')
      .set('Content-Type', 'application/json; charset=foo')
      .send('{}')
      .expect(415);
    expect((response.body as ApiError).code).toBe('invalid_request');
  });

  it('stops waiting for a stuck database', async () => {
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const blocker = prisma.$transaction(
      async (transaction) => {
        await transaction.$executeRaw`LOCK TABLE lender`;
        locked.resolve();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await locked.promise;
    const response = await post(CASE_2).timeout(10_000);
    release.resolve();
    await blocker;
    expect(response.status).toBe(503);
    expect((response.body as ApiError).code).toBe('database_unavailable');
  }, 15_000);

  it('must not be cached', async () => {
    expect((await post(CASE_2)).headers['cache-control']).toBe('no-store');
  });
});

describe('database rules', () => {
  it.each([
    `"interestRateBp" = -1`,
    `"bufferBp" = 10001`,
    `"rentShareBp" = 12000`,
    `"cardCommitmentBp" = -1`,
    `"minExpenseSingle" = -1`,
    `"minExpenseCouple" = 'NaN'`,
    `"minPerDependant" = 'NaN'`,
    `"maxDtiMultiple" = 0`,
    `"maxDtiMultiple" = 'NaN'`,
    `"key" = ' '`,
    `"name" = ''`,
  ])('refuses to store a lender with %s', async (change) => {
    await expect(prisma.$executeRawUnsafe(`UPDATE lender SET ${change} WHERE key = 'A'`)).rejects.toThrow();
  });
});

describe('GET /api/health', () => {
  it('reports readiness and the running commit', async () => {
    const response = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', commit: 'local' });
  });

  it('answers a ping without touching the database', async () => {
    const query = vi.spyOn(app.get(PrismaService), '$queryRaw');
    await request(app.getHttpServer()).get('/api/health/live').expect(200, { status: 'ok' });
    expect(query).not.toHaveBeenCalled();
    query.mockRestore();
  });
});
