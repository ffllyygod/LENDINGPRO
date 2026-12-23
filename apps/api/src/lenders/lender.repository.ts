import { Injectable } from '@nestjs/common';
import { ApiException } from '../common/api-exception.ts';
import type { Lender } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { type RuleSet, toRuleSet } from './lender-rules.ts';

@Injectable()
export class LenderRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Loads all rules in one query. Any problem stops the calculation: no partial ranking. */
  async loadRuleSet(): Promise<RuleSet> {
    let rows: Lender[];
    try {
      rows = await this.prisma.lender.findMany({ orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }] });
    } catch (error) {
      throw ApiException.unavailable(
        'database_unavailable',
        'The database is unavailable. Please try again shortly.',
        error,
      );
    }
    if (rows.length === 0) {
      throw ApiException.unavailable('lender_rules_missing', 'No lender rules are configured.');
    }
    try {
      return toRuleSet(
        rows.map((row) => ({
          ...row,
          minExpenseSingle: row.minExpenseSingle.toFixed(),
          minExpenseCouple: row.minExpenseCouple.toFixed(),
          minPerDependant: row.minPerDependant.toFixed(),
          maxDtiMultiple: row.maxDtiMultiple.toFixed(),
        })),
      );
    } catch (error) {
      throw ApiException.unavailable(
        'lender_rules_invalid',
        'A lender rule is not configured correctly.',
        error,
      );
    }
  }
}
