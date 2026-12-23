import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../common/api-exception.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import type { LenderAction, LenderChange, LenderRule, LenderRules } from '../contracts.ts';
import { type Lender, Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import type { NewLenderRule } from './lender-input.schema.ts';
import { type RuleSet, lenderRuleSchema } from './lender-rules.ts';
import { LenderRepository } from './lender.repository.ts';

/** The assistant's tool accepts this many lenders, and the screen stays readable. */
export const MAX_LENDERS = 20;
const HISTORY_LENGTH = 20;

/** PostgreSQL refuses to look up anything larger in an integer column. */
const LARGEST_ID = 2_147_483_647;

@Injectable()
export class LenderService {
  private readonly logger = new Logger('LenderRules');

  constructor(
    private readonly prisma: PrismaService,
    private readonly lenders: LenderRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(): Promise<LenderRules> {
    const { rules, version } = await this.lenders.loadRuleSet();
    return { rules: [...rules], rulesVersion: version, canEdit: this.config.ADMIN_PASSWORD !== undefined };
  }

  /** The latest changes, newest first. The rules are public, so their history is too. */
  async history(): Promise<LenderChange[]> {
    const { rules } = await this.lenders.loadRuleSet();
    const rows = await this.prisma.lenderChange.findMany({
      orderBy: { id: 'desc' },
      take: HISTORY_LENGTH,
    });
    return rows.map((row) => {
      const { before, after } = snapshots(row);
      return {
        id: row.id,
        at: row.at.toISOString(),
        action: row.action,
        before,
        after,
        canUndo: isSame(find(row.lenderKey, rules), after),
      };
    });
  }

  add(rule: NewLenderRule, rulesVersion: string): Promise<LenderRules> {
    return this.change('add', rulesVersion, async (transaction, { rules }) => {
      refuseMoreThanMax(rules);
      refuseTakenName(rule.name, rules);
      const past = await transaction.lenderChange.findMany({
        distinct: ['lenderKey'],
        select: { lenderKey: true },
      });
      const key = freeKey(
        rules.map((existing) => existing.key),
        past.map((change) => change.lenderKey),
      );
      const { _max } = await transaction.lender.aggregate({ _max: { sortOrder: true } });
      return transaction.lender.create({ data: { ...rule, key, sortOrder: (_max.sortOrder ?? 0) + 1 } });
    });
  }

  update(key: string, rule: NewLenderRule, rulesVersion: string): Promise<LenderRules> {
    return this.change('edit', rulesVersion, async (transaction, { rules }) => {
      requireLender(key, rules);
      refuseTakenName(
        rule.name,
        rules.filter((existing) => existing.key !== key),
      );
      return transaction.lender.update({ where: { key }, data: rule });
    });
  }

  remove(key: string, rulesVersion: string): Promise<LenderRules> {
    return this.change('remove', rulesVersion, async (transaction, { rules }) => {
      requireLender(key, rules);
      refuseLast(rules);
      return transaction.lender.delete({ where: { key } });
    });
  }

  /** Puts a lender back as it was before one change, unless it has changed again since. */
  undo(id: number, rulesVersion: string): Promise<LenderRules> {
    return this.change('undo', rulesVersion, async (transaction, { rules }) => {
      const row = id <= LARGEST_ID ? await transaction.lenderChange.findUnique({ where: { id } }) : null;
      if (!row) throw notFound('That change no longer exists.');
      const { lenderKey: key, sortOrder } = row;
      const { before, after } = snapshots(row);
      const now = find(key, rules);
      if (!isSame(now, after)) {
        const { name } = (now ?? after ?? before)!;
        throw conflict('cannot_undo', `${name} has changed again since then, so this can\u2019t be undone.`);
      }
      if (!before) {
        refuseLast(rules);
        return transaction.lender.delete({ where: { key } });
      }
      const others = rules.filter((rule) => rule.key !== key);
      if (isTaken(before.name, others)) {
        throw conflict('cannot_undo', `Another lender is now called ${before.name}. Rename it first.`);
      }
      if (now) return transaction.lender.update({ where: { key }, data: before });
      refuseMoreThanMax(rules);
      return transaction.lender.create({ data: { ...before, sortOrder } });
    });
  }

  /**
   * Checks and writes in one serializable transaction. If two admins save at
   * the same moment, PostgreSQL lets one through and the other gets a conflict.
   * The history row is part of the transaction, so neither exists without the other.
   */
  private async change(
    action: LenderAction,
    rulesVersion: string,
    write: (transaction: Prisma.TransactionClient, current: RuleSet) => Promise<Lender>,
  ): Promise<LenderRules> {
    let lender: string;
    try {
      lender = await this.prisma.$transaction(
        async (transaction) => {
          const current = await this.lenders.loadRuleSet(transaction);
          if (current.version !== rulesVersion) throw changedMeanwhile();
          const { key, sortOrder } = await write(transaction, current);
          const before = find(key, current.rules);
          const after = find(key, (await this.lenders.loadRuleSet(transaction)).rules);
          if (!isSame(before, after)) {
            await transaction.lenderChange.create({
              data: { action, lenderKey: key, sortOrder, before: json(before), after: json(after) },
            });
          }
          return key;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      throw lostTheRace(error) ? changedMeanwhile() : error;
    }
    this.logger.log(JSON.stringify({ event: 'lender_rules', action, lender }));
    return this.list();
  }
}

/**
 * Prisma reports a lost race in two ways. A failed query has a Prisma code. A
 * failed commit has only the PostgreSQL code, 40001, inside the driver's error.
 * Reading the rules wraps either one in an error that is safe to show.
 */
export function lostTheRace(error: unknown): boolean {
  if (error instanceof ApiException) return lostTheRace(error.cause);
  if (error instanceof Prisma.PrismaClientKnownRequestError) return ['P2034', 'P2002'].includes(error.code);
  const cause = error instanceof Error ? error.cause : null;
  return (
    typeof cause === 'object' && cause !== null && 'originalCode' in cause && cause.originalCode === '40001'
  );
}

const find = (key: string, rules: RuleSet['rules']) => rules.find((rule) => rule.key === key) ?? null;
const json = (rule: LenderRule | null) => (rule ? { ...rule } : Prisma.DbNull);

/** Stored rules are checked again, because a restored one goes straight into calculations. */
const snapshots = (row: { before: unknown; after: unknown }) => ({
  before: lenderRuleSchema.nullable().parse(row.before),
  after: lenderRuleSchema.nullable().parse(row.after),
});
// The schema fixes the key order, so equal rules always give equal text.
const isSame = (one: LenderRule | null, other: LenderRule | null) =>
  JSON.stringify(one) === JSON.stringify(other);

const conflict = (code: string, message: string) => new ApiException(HttpStatus.CONFLICT, { code, message });
const notFound = (message: string) => new ApiException(HttpStatus.NOT_FOUND, { code: 'not_found', message });
const changedMeanwhile = () =>
  conflict(
    'rules_changed',
    'Lender rules have changed since you opened this page. Check them, then try again.',
  );

function requireLender(key: string, rules: RuleSet['rules']): void {
  if (rules.some((rule) => rule.key === key)) return;
  throw notFound('That lender no longer exists.');
}

function refuseLast(rules: RuleSet['rules']): void {
  if (rules.length === 1) throw conflict('last_lender', 'Keep at least one lender.');
}

function refuseMoreThanMax(rules: RuleSet['rules']): void {
  if (rules.length < MAX_LENDERS) return;
  throw conflict('too_many_lenders', `There can be at most ${MAX_LENDERS} lenders.`);
}

const isTaken = (name: string, others: RuleSet['rules']) =>
  others.some((rule) => rule.name.toLowerCase() === name.toLowerCase());

function refuseTakenName(name: string, others: RuleSet['rules']): void {
  if (!isTaken(name, others)) return;
  throw ApiException.invalid([{ path: 'name', message: 'Another lender already has this name' }]);
}

/**
 * The next letter that no lender has had, so that a removed lender can still
 * come back. After 26 lenders, letters of removed ones are used again.
 */
const freeKey = (taken: readonly string[], past: readonly string[]) => {
  const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((letter) => !taken.includes(letter));
  return free.find((letter) => !past.includes(letter)) ?? free[0]!;
};
