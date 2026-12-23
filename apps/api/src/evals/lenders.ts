import 'dotenv/config';
import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.ts';
import { ApiException } from '../common/api-exception.ts';
import type { LenderDraft } from '../contracts.ts';
import { LENDER_PROMPT_VERSION } from '../lenders/lender-draft.ts';
import { LenderDraftService } from '../lenders/lender-draft.service.ts';

/**
 * Sends lender descriptions to a real model and compares the filled-in form
 * with fixed expected values. It needs the three lenders from the brief in the
 * database, and saves nothing there. Run with `npm run eval:lenders`.
 */
interface EvalCase {
  id: string;
  text: string;
  /** The description should be refused. */
  problem?: true;
  action?: LenderDraft['action'];
  basedOn?: string;
  values?: Partial<LenderDraft['values']>;
}

const DOCS = new URL('../../../../docs/', import.meta.url);
const GAP_MS = 5_000; // stays under the outbound limit of 15 a minute

function problems(expected: EvalCase, { action, basedOn, values }: LenderDraft): string[] {
  if (expected.problem) return ['filled in a form'];
  const found: string[] = [];
  if (action !== expected.action) found.push(`action ${action}`);
  if ((basedOn?.key ?? undefined) !== expected.basedOn) found.push(`based on ${basedOn?.key ?? 'nothing'}`);
  for (const [name, value] of Object.entries(expected.values ?? {})) {
    const actual = values[name as keyof typeof values];
    if (actual !== value) found.push(`${name} is "${actual}", expected "${value}"`);
  }
  return found;
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const drafts = app.get(LenderDraftService);
const cases = JSON.parse(readFileSync(new URL('evals-lenders.json', DOCS), 'utf8')) as EvalCase[];
const results: { id: string; passed: boolean; problems: string[]; model: string | null; ms: number }[] = [];
for (const one of cases) {
  const startedAt = Date.now();
  let found: string[];
  let model: string | null = null;
  try {
    const draft = await drafts.draft(one.text, AbortSignal.timeout(30_000));
    model = `${draft.trace.provider} ${draft.trace.model}`;
    found = problems(one, draft);
    if (found.length > 0) console.log(JSON.stringify({ found: draft.found, notes: draft.notes }));
  } catch (error) {
    const refused = error instanceof ApiException && error.getStatus() === 422;
    found = refused && one.problem ? [] : [error instanceof Error ? error.message : 'failed'];
  }
  const ms = Date.now() - startedAt;
  results.push({ id: one.id, passed: found.length === 0, problems: found, model, ms });
  console.log(`${found.length === 0 ? 'pass' : 'FAIL'} ${one.id} ${ms} ms ${found.join('; ')}`);
  await sleep(Math.max(0, GAP_MS - ms));
}
const passed = results.filter((result) => result.passed).length;
console.log(`${passed}/${results.length} with prompt ${LENDER_PROMPT_VERSION}`);
if (process.argv.includes('--save')) {
  const report = {
    date: new Date().toISOString().slice(0, 10),
    prompt: LENDER_PROMPT_VERSION,
    passed,
    results,
  };
  writeFileSync(new URL('eval-results-lenders.json', DOCS), `${JSON.stringify(report, null, 2)}\n`);
}
await app.close();
