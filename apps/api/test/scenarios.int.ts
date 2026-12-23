import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApiError,
  CalculationResponse,
  SavedScenario,
  ScenarioComparison,
  ScenarioSummary,
} from '../src/contracts.ts';
import { SAVES_PER_MINUTE } from '../src/scenarios/scenarios.controller.ts';
import type { PrismaService } from '../src/prisma/prisma.service.ts';
import { createApp, seed } from './app.ts';
import { CASE_1, CASE_2 } from './fixtures.ts';

const ORIGIN = 'http://localhost:3000';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let app: NestExpressApplication;
let prisma: PrismaService;
let rulesVersion: string;

beforeAll(async () => {
  ({ app, prisma } = await createApp());
});
afterAll(() => app.close());
beforeEach(async () => {
  await prisma.scenario.deleteMany();
  await prisma.lender.deleteMany();
  seed();
  const response = await request(app.getHttpServer()).post('/api/calculations').send(CASE_2).expect(200);
  rulesVersion = (response.body as CalculationResponse).rulesVersion;
});

/** A browser: keeps its cookies and sends its origin on every request. */
const browser = () => request.agent(app.getHttpServer()).set('Origin', ORIGIN);
type Browser = ReturnType<typeof browser>;

const draft = (changes: object = {}) => ({ name: 'Smith family', inputs: CASE_2, rulesVersion, ...changes });
const save = async (user: Browser, changes: object = {}) =>
  (await user.post('/api/scenarios').send(draft(changes)).expect(201)).body as SavedScenario;
const open = async (user: Browser, id: string) =>
  (await user.get(`/api/scenarios/${id}`).expect(200)).body as SavedScenario;
const codeOf = (response: { body: unknown }) => (response.body as ApiError).code;

describe('saving and reopening', () => {
  it('stores the inputs and results computed by the server', async () => {
    const user = browser();
    const saved = await save(user, { name: '  Smith family  ' });
    expect(saved).toMatchObject({ name: 'Smith family', revision: 1, rulesAreCurrent: true });
    expect(saved.calculation).toMatchObject({
      inputs: CASE_2,
      highestMaximum: '935000.00',
      leaderKeys: ['A', 'C'],
    });
    expect(await open(user, saved.id)).toEqual(saved);
  });

  it('reopens an amount with the pay period it was typed in', async () => {
    const user = browser();
    const enteredAs = { livingMonthly: { amount: '1000', per: 'week' } };
    const { id } = await save(user, { inputs: { ...CASE_2, enteredAs } });
    expect((await open(user, id)).calculation.inputs).toMatchObject({ livingMonthly: '4333.33', enteredAs });
  });

  it('uses the session that the calculation started', async () => {
    const user = browser();
    const calculated = await user.post('/api/calculations').send(CASE_2).expect(200);
    expect(String(calculated.headers['set-cookie'])).toMatch(/lp_session=[\w-]{43};.*HttpOnly/);
    const saved = await user.post('/api/scenarios').send(draft()).expect(201);
    expect(saved.headers['set-cookie']).toBeUndefined();
    const again = await user.post('/api/calculations').send(CASE_2).expect(200);
    expect(again.headers['set-cookie']).toBeUndefined();
    expect((await user.get('/api/scenarios').expect(200)).body).toHaveLength(1);
  });

  it('lists the most recently updated scenario first', async () => {
    const user = browser();
    const first = await save(user, { name: 'First' });
    await save(user, { name: 'Second', inputs: CASE_1 });
    await user
      .put(`/api/scenarios/${first.id}`)
      .send(draft({ name: 'First again', revision: 1 }))
      .expect(200);
    const list = (await user.get('/api/scenarios').expect(200)).body as ScenarioSummary[];
    expect(list.map((item) => [item.name, item.highestMaximum])).toEqual([
      ['First again', '935000.00'],
      ['Second', '607000.00'],
    ]);
  });

  it('recalculates on update and increases the revision', async () => {
    const user = browser();
    const { id } = await save(user);
    const body = draft({ inputs: { ...CASE_2, cardLimits: '5000' }, revision: 1 });
    const updated = (await user.put(`/api/scenarios/${id}`).send(body).expect(200)).body as SavedScenario;
    expect(updated).toMatchObject({
      revision: 2,
      calculation: { highestMaximum: '973000.00', leaderKeys: ['B'] },
    });
    expect(await open(user, id)).toEqual(updated);
  });

  it('keeps the saved result when a lender rule changes later', async () => {
    const user = browser();
    const saved = await save(user);
    await prisma.lender.update({ where: { key: 'A' }, data: { maxDtiMultiple: 5 } });
    expect(await open(user, saved.id)).toEqual({ ...saved, rulesAreCurrent: false });
  });
});

describe('conflicts', () => {
  it('refuses to save a result based on old rules', async () => {
    const user = browser();
    await prisma.lender.update({ where: { key: 'A' }, data: { interestRateBp: 650 } });
    const response = await user.post('/api/scenarios').send(draft()).expect(409);
    expect(codeOf(response)).toBe('rules_changed');
    expect(await prisma.scenario.count()).toBe(0);
  });

  it('refuses an update from an outdated tab and keeps the newer save', async () => {
    const user = browser();
    const { id } = await save(user);
    await user
      .put(`/api/scenarios/${id}`)
      .send(draft({ name: 'Tab one', revision: 1 }))
      .expect(200);
    const response = await user
      .put(`/api/scenarios/${id}`)
      .send(draft({ name: 'Tab two', revision: 1 }))
      .expect(409);
    expect(codeOf(response)).toBe('scenario_changed');
    expect((await open(user, id)).name).toBe('Tab one');
  });

  it('lets only one of two simultaneous updates win', async () => {
    const user = browser();
    const { id } = await save(user);
    const responses = await Promise.all(
      ['One', 'Two'].map((name) => user.put(`/api/scenarios/${id}`).send(draft({ name, revision: 1 }))),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  });
});

describe('isolation between browsers', () => {
  it('hides scenarios from every other browser', async () => {
    const { id } = await save(browser());
    const stranger = browser();
    await save(stranger, { name: 'Their own' });
    const list = (await stranger.get('/api/scenarios').expect(200)).body as ScenarioSummary[];
    expect(list.map((item) => item.name)).toEqual(['Their own']);
    await stranger.get(`/api/scenarios/${id}`).expect(404);
    await stranger
      .put(`/api/scenarios/${id}`)
      .send(draft({ revision: 1 }))
      .expect(404);
  });

  it('gives a browser without a cookie an empty list', async () => {
    await save(browser());
    expect((await browser().get('/api/scenarios').expect(200)).body).toEqual([]);
  });

  it('sets an HttpOnly cookie and stores only its digest', async () => {
    const response = await browser().post('/api/scenarios').send(draft()).expect(201);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = /lp_session=([^;]+)/.exec(cookie)?.[1] ?? '';
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(JSON.stringify(await prisma.scenario.findMany())).not.toContain(token);
  });

  it('replaces a session cookie it did not issue', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/scenarios')
      .set('Origin', ORIGIN)
      .set('Cookie', 'lp_session=guess')
      .send(draft())
      .expect(201);
    expect(String(response.headers['set-cookie'])).toMatch(/lp_session=[\w-]{43};/);
  });
});

describe('bad requests', () => {
  it.each([
    ['a blank name', { name: '   ' }, 'name', 'Enter a name for this scenario'],
    ['an invisible name', { name: '\u200b' }, 'name', 'Enter a name for this scenario'],
    ['a long name', { name: 'x'.repeat(81) }, 'name', 'Use 80 characters or fewer'],
    [
      'a bad input',
      { inputs: { ...CASE_2, netMonthly: '-1' } },
      'inputs.netMonthly',
      'Net monthly income cannot be negative',
    ],
    ['hidden characters', { name: 'Smith\u0000' }, 'name', 'Remove the hidden characters from the name'],
    ['a client-made result', { result: {} }, 'result', 'Unknown field'],
    ['a chosen owner', { ownerDigest: 'x' }, 'ownerDigest', 'Unknown field'],
  ])('rejects %s', async (_label, changes, path, message) => {
    const response = await browser().post('/api/scenarios').send(draft(changes)).expect(400);
    expect((response.body as ApiError).fields).toEqual([{ path, message }]);
  });

  it.each([undefined, 'https://evil.example'])('rejects a save from origin %s', async (origin) => {
    const attempt = request(app.getHttpServer()).post('/api/scenarios');
    if (origin) void attempt.set('Origin', origin);
    expect(codeOf(await attempt.send(draft()).expect(403))).toBe('origin_not_allowed');
  });

  it('limits how fast one address can save', async () => {
    const { app: ownApp } = await createApp();
    const attempt = (address: string) =>
      request(ownApp.getHttpServer())
        .post('/api/scenarios')
        .set({ Origin: ORIGIN, 'X-Forwarded-For': address })
        .send(draft());
    try {
      for (let i = 0; i < SAVES_PER_MINUTE; i++) await attempt('192.0.2.1').expect(201);
      expect(codeOf(await attempt('192.0.2.1').expect(429))).toBe('too_many_saves');
      await attempt('192.0.2.2').expect(201);
    } finally {
      await ownApp.close();
    }
  });

  it.each(['not-an-id', UNKNOWN_ID])('returns 404 for %s', async (id) => {
    const user = browser();
    await save(user);
    await user.get(`/api/scenarios/${id}`).expect(404);
    await user
      .put(`/api/scenarios/${id}`)
      .send(draft({ revision: 1 }))
      .expect(404);
  });
});

describe('comparing two saved scenarios', () => {
  const compare = (user: Browser, first: string, second: string) =>
    user.get(`/api/scenarios/compare?first=${first}&second=${second}`);

  it('shows each lender, every changed detail and the difference', async () => {
    const user = browser();
    const first = await save(user);
    const second = await save(user, { name: 'Cards cut', inputs: { ...CASE_2, cardLimits: '5000' } });
    const body = (await compare(user, first.id, second.id).expect(200)).body as ScenarioComparison;
    expect(body).toMatchObject({ first, second, highestChange: '38000.00', sameRules: true });
    expect(body.lenders).toEqual([
      { name: 'Lender A', first: '935000.00', second: '935000.00', change: '0.00' },
      { name: 'Lender B', first: '926000.00', second: '973000.00', change: '47000.00' },
      { name: 'Lender C', first: '935000.00', second: '935000.00', change: '0.00' },
    ]);
    expect(body.inputs).toEqual([{ field: 'cardLimits', from: '15000', to: '5000' }]);
  });

  it('says when the rules or the lenders differ', async () => {
    const user = browser();
    const first = await save(user);
    await prisma.lender.update({ where: { key: 'A' }, data: { name: 'Lender X' } });
    const calculated = await user.post('/api/calculations').send(CASE_2);
    const second = await save(user, { rulesVersion: (calculated.body as CalculationResponse).rulesVersion });
    const body = (await compare(user, first.id, second.id).expect(200)).body as ScenarioComparison;
    expect(body.sameRules).toBe(false);
    expect(body.lenders).toContainEqual({ name: 'Lender A', first: '935000.00', second: null, change: null });
    expect(body.lenders).toContainEqual({ name: 'Lender X', first: null, second: '935000.00', change: null });
  });

  it('never shows another browser’s scenario', async () => {
    const [user, other] = [browser(), browser()];
    const mine = await save(user);
    const theirs = await save(other);
    for (const second of [theirs.id, UNKNOWN_ID, 'not-an-id']) {
      expect(codeOf(await compare(user, mine.id, second).expect(404))).toBe('scenario_not_found');
    }
    await request(app.getHttpServer())
      .get(`/api/scenarios/compare?first=${mine.id}&second=${mine.id}`)
      .expect(404);
  });
});
