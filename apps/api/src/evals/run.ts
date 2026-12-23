import 'dotenv/config';
import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { Decimal } from 'decimal.js';
import { AppModule } from '../app.module.ts';
import { AssistantService } from '../assistant/assistant.service.ts';
import { PROMPT_VERSION } from '../assistant/tools.ts';
import { CalculationService } from '../calculations/calculation.service.ts';
import type {
  AnswerKind,
  AskResponse,
  CalculationResponse,
  LenderResult,
  PreviousQuestion,
  ScenarioInputs,
} from '../contracts.ts';

/**
 * Asks a real model the evaluation questions through the production service and
 * compares its answers with fixed expected data. Run with `npm run eval`, and
 * add `-- held-out`, `-- review` or `-- broker` for the other sets. `--save` keeps the result.
 */
interface EvalCase {
  id: string;
  caseId: number;
  /** Asked first, so that the question continues from its answer. */
  after?: string | string[];
  question: string;
  /** Several kinds are listed when more than one is a fair reading. */
  kind: AnswerKind | AnswerKind[];
  patch?: Record<string, string>;
  /** Maximum, binding limit, and the change from the same lender's starting amount. */
  rows?: Record<string, [maximum: number, limit: string, change?: number]>;
  facts?: Record<string, number>;
  /** For a target loan: the amount each lender needs. Null when no amount is enough. */
  targets?: Record<string, Record<string, number | null>>;
  /** The answer has figures, but which ones is open. */
  figures?: boolean;
  /** Text the reader must be able to see in the answer or its notes. */
  says?: string[];
}

const DOCS = new URL('../../../../docs/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, DOCS), 'utf8');
// 12 a minute. The outbound limit is 15, and a reply without a tool call is asked for twice.
// Set EVAL_GAP_SECONDS higher when a free service refuses at this pace.
const GAP_MS = 1_000 * Number(process.env.EVAL_GAP_SECONDS ?? 5);

function caseInputs(): Map<number, ScenarioInputs> {
  const [header, ...lines] = read('reference.csv')
    .trim()
    .split('\n')
    .map((line) => line.trim().split(','));
  return new Map(
    lines.map((cells) => {
      const row = Object.fromEntries(header!.map((name, index) => [name, cells[index]!]));
      const { applicantType, dependants, termYears, netMonthly, grossAnnual, rentMonthly } = row;
      const { livingMonthly, repaymentsMonthly, loanBalances, cardLimits, caseId } = row;
      const inputs = {
        applicantType,
        dependants: Number(dependants),
        netMonthly,
        grossAnnual,
        rentMonthly,
        livingMonthly,
        repaymentsMonthly,
        loanBalances,
        cardLimits,
        termYears: Number(termYears),
      } as ScenarioInputs;
      return [Number(caseId), inputs];
    }),
  );
}

const same = (actual: string | number | null | undefined, expected: number | string) =>
  actual !== null && actual !== undefined && new Decimal(actual).eq(expected);

/** Lists every difference from the expected data. An empty list is a pass. */
function problems(expected: EvalCase, answer: AskResponse, baseline: CalculationResponse): string[] {
  const kinds = [expected.kind].flat();
  if (!kinds.includes(answer.kind)) return [`answered as ${answer.kind}, expected ${kinds.join(' or ')}`];
  const visible = [...answer.answer, ...answer.notes].join(' ');
  const found = (expected.says ?? [])
    .filter((text) => !visible.includes(text))
    .map((text) => `never said "${text}"`);
  if (expected.targets) {
    const needed = Object.fromEntries(
      answer.targets.map(({ lenderKey, needs }) => [
        lenderKey,
        Object.fromEntries(
          needs.map(({ field, needed }) => [field, needed === null ? null : Number(needed)]),
        ),
      ]),
    );
    if (!isDeepStrictEqual(needed, expected.targets)) found.push(`needs were ${JSON.stringify(needed)}`);
  }
  if (!expected.rows || answer.kind === 'clarify') {
    if (expected.figures || expected.targets) return found;
    if (answer.lenders.length > 0 || answer.variant) found.push('gave figures');
    return found;
  }
  if (answer.trace.tool !== 'calculate_borrowing_power') found.push(`called ${answer.trace.tool}`);

  const patch = Object.fromEntries(answer.changes.map(({ field, to }) => [field, to]));
  const wanted = expected.patch ?? {};
  const samePatch =
    Object.keys(patch).length === Object.keys(wanted).length &&
    Object.entries(wanted).every(([field, value]) =>
      field === 'applicantType' ? patch[field] === value : same(patch[field], value),
    );
  if (!samePatch) found.push(`changed ${JSON.stringify(patch)}, expected ${JSON.stringify(wanted)}`);

  for (const [key, [maximum, limit, change = 0]] of Object.entries(expected.rows)) {
    const lender = answer.lenders.find((one) => one.lenderKey === key);
    if (!lender || !same(lender.maximum, maximum) || lender.limit !== limit || !same(lender.change, change)) {
      found.push(`lender ${key} was ${lender?.maximum} (${lender?.limit}), change ${lender?.change}`);
    }
  }
  const results = (answer.variant ?? baseline).results;
  for (const [path, value] of Object.entries(expected.facts ?? {})) {
    if (path === 'highestDelta') {
      if (!same(answer.highestChange, value)) found.push(`highest change was ${answer.highestChange}`);
      continue;
    }
    const [key, name] = path.split('.') as [string, string];
    const field = (name === 'assessmentBp' ? 'assessmentRateBp' : name) as keyof LenderResult;
    const actual = results.find((result) => result.lenderKey === key)?.[field];
    if (!same(actual as string, value)) found.push(`${path} was ${String(actual)}`);
  }
  return found;
}

async function main(): Promise<void> {
  const set = ['held-out', 'review', 'broker'].find((name) => process.argv.includes(name)) ?? 'main';
  const cases = JSON.parse(read(set === 'main' ? 'evals.json' : `evals-${set}.json`)) as EvalCase[];
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const assistant = app.get(AssistantService);
  const calculations = app.get(CalculationService);
  const inputsOf = caseInputs();
  const results: { id: string; passed: boolean; model: string | null; ms: number; problems: string[] }[] = [];

  for (const one of cases) {
    const startedAt = Date.now();
    const inputs = inputsOf.get(one.caseId)!;
    const baseline = await calculations.calculate(inputs);
    let model: string | null = null;
    let found: string[];
    let shown = '';
    try {
      // A fresh session each time, so our own limit on users does not apply.
      const asker = { session: one.id, address: one.id, signal: new AbortController().signal };
      const request = { inputs, rulesVersion: baseline.rulesVersion };
      let previous: PreviousQuestion | undefined;
      for (const question of [one.after ?? []].flat()) {
        const earlier = await assistant.ask({ ...request, question, ...(previous && { previous }) }, asker);
        previous = earlier.next;
        await sleep(GAP_MS);
      }
      const answer = await assistant.ask(
        { ...request, question: one.question, ...(previous && { previous }) },
        asker,
      );
      model = `${answer.trace.provider} ${answer.trace.model}`;
      found = problems(one, answer, baseline);
      shown = answer.answer.join(' ');
    } catch (error) {
      found = [`no answer: ${error instanceof Error ? error.message : 'unknown error'}`];
    }
    const ms = Date.now() - startedAt;
    results.push({ id: one.id, passed: found.length === 0, model, ms, problems: found });
    console.log(`${found.length === 0 ? 'PASS' : 'FAIL'}  ${one.id}  ${ms}ms  ${one.question}`);
    if (found.length > 0) console.log(`      ${found.join('; ')}`);
    if (process.argv.includes('--show')) console.log(`      ${shown}`);
    await sleep(Math.max(0, GAP_MS - ms));
  }

  const passed = results.filter((result) => result.passed).length;
  const times = results.map((result) => result.ms).sort((a, b) => a - b);
  const summary = {
    set,
    date: new Date().toISOString(),
    promptVersion: PROMPT_VERSION,
    models: [...new Set(results.map((result) => result.model))],
    passed,
    total: results.length,
    medianMs: times[Math.floor(times.length / 2)],
    slowestMs: times.at(-1),
    failures: results.filter((result) => !result.passed).map(({ id, problems }) => ({ id, problems })),
    results: results.map(({ id, passed, ms }) => ({ id, passed, ms })),
  };
  console.log(
    `\n${passed}/${results.length} passed with prompt ${PROMPT_VERSION} on ${summary.models.join(', ')}`,
  );
  if (process.argv.includes('--save')) {
    writeFileSync(new URL(`eval-results-${summary.set}.json`, DOCS), `${JSON.stringify(summary, null, 2)}\n`);
  }
  await app.close();
  process.exitCode = passed === results.length ? 0 : 1;
}

await main();
