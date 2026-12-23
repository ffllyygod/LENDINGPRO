import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../common/api-exception.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import type { LenderRules } from '../contracts.ts';
import { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import type { NewLenderRule } from './lender-input.schema.ts';
import type { RuleSet } from './lender-rules.ts';
import { LenderRepository } from './lender.repository.ts';

/** The assistant's tool accepts this many lenders, and the screen stays readable. */
export const MAX_LENDERS = 20;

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

  add(rule: NewLenderRule, rulesVersion: string): Promise<LenderRules> {
    return this.change('add', rulesVersion, async (transaction, { rules }) => {
      if (rules.length >= MAX_LENDERS) {
        throw conflict('too_many_lenders', `There can be at most ${MAX_LENDERS} lenders.`);
      }
      refuseTakenName(rule.name, rules);
      const key = freeKey(rules.map((existing) => existing.key));
      const { _max } = await transaction.lender.aggregate({ _max: { sortOrder: true } });
      await transaction.lender.create({ data: { ...rule, key, sortOrder: (_max.sortOrder ?? 0) + 1 } });
      return key;
    });
  }

  update(key: string, rule: NewLenderRule, rulesVersion: string): Promise<LenderRules> {
    return this.change('edit', rulesVersion, async (transaction, { rules }) => {
      requireLender(key, rules);
      refuseTakenName(
        rule.name,
        rules.filter((existing) => existing.key !== key),
      );
      await transaction.lender.update({ where: { key }, data: rule });
      return key;
    });
  }

  remove(key: string, rulesVersion: string): Promise<LenderRules> {
    return this.change('remove', rulesVersion, async (transaction, { rules }) => {
      requireLender(key, rules);
      if (rules.length === 1) throw conflict('last_lender', 'Keep at least one lender.');
      await transaction.lender.delete({ where: { key } });
      return key;
    });
  }

  /**
   * Checks and writes in one serializable transaction. If two admins save at
   * the same moment, PostgreSQL lets one through and the other gets a conflict.
   */
  private async change(
    action: 'add' | 'edit' | 'remove',
    rulesVersion: string,
    write: (transaction: Prisma.TransactionClient, current: RuleSet) => Promise<string>,
  ): Promise<LenderRules> {
    let lender: string;
    try {
      lender = await this.prisma.$transaction(
        async (transaction) => {
          const current = await this.lenders.loadRuleSet(transaction);
          if (current.version !== rulesVersion) throw changedMeanwhile();
          return write(transaction, current);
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
 */
function lostTheRace(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return ['P2034', 'P2002'].includes(error.code);
  const cause = error instanceof Error ? error.cause : null;
  return (
    typeof cause === 'object' && cause !== null && 'originalCode' in cause && cause.originalCode === '40001'
  );
}

const conflict = (code: string, message: string) => new ApiException(HttpStatus.CONFLICT, { code, message });
const changedMeanwhile = () =>
  conflict(
    'rules_changed',
    'Lender rules have changed since you opened this page. Check them, then try again.',
  );

function requireLender(key: string, rules: RuleSet['rules']): void {
  if (rules.some((rule) => rule.key === key)) return;
  throw new ApiException(HttpStatus.NOT_FOUND, {
    code: 'not_found',
    message: 'That lender no longer exists.',
  });
}

function refuseTakenName(name: string, others: RuleSet['rules']): void {
  if (!others.some((rule) => rule.name.toLowerCase() === name.toLowerCase())) return;
  throw ApiException.invalid([{ path: 'name', message: 'Another lender already has this name' }]);
}

/** The next unused letter. There are always enough, because MAX_LENDERS is below 26. */
const freeKey = (taken: readonly string[]) =>
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((letter) => !taken.includes(letter))!;
