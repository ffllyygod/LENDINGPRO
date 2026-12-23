import { HttpStatus, Injectable } from '@nestjs/common';
import { CalculationService } from '../calculations/calculation.service.ts';
import { ApiException } from '../common/api-exception.ts';
import type {
  CalculationResponse,
  SavedScenario,
  SaveScenarioRequest,
  ScenarioSummary,
  UpdateScenarioRequest,
} from '../contracts.ts';
import type { Prisma, Scenario } from '../generated/prisma/client.ts';
import { LenderRepository } from '../lenders/lender.repository.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { scenarioNotFound } from './scenario-not-found.ts';

/** Increase when the stored JSON changes shape, and convert or reject older rows. */
const SCHEMA_VERSION = 1;
const LIST_LIMIT = 100;

// A stored JSON column needs a plain JSON type; our interfaces are plain JSON already.
const json = (value: unknown) => value as Prisma.InputJsonValue;

@Injectable()
export class ScenarioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lenders: LenderRepository,
    private readonly calculations: CalculationService,
  ) {}

  async list(owner: string): Promise<ScenarioSummary[]> {
    const rows = await this.prisma.scenario.findMany({
      where: { ownerDigest: owner, schemaVersion: SCHEMA_VERSION },
      orderBy: { updatedAt: 'desc' },
      take: LIST_LIMIT,
      select: { id: true, name: true, updatedAt: true, result: true },
    });
    return rows.map(({ id, name, updatedAt, result }) => ({
      id,
      name,
      updatedAt: updatedAt.toISOString(),
      highestMaximum: (result as unknown as CalculationResponse).highestMaximum,
    }));
  }

  async open(owner: string, id: string): Promise<SavedScenario> {
    const row = await this.prisma.scenario.findFirst({ where: { id, ownerDigest: owner } });
    if (!row) throw scenarioNotFound();
    const { version } = await this.lenders.loadRuleSet();
    return toSavedScenario(row, version);
  }

  async create(owner: string, request: SaveScenarioRequest): Promise<SavedScenario> {
    const { version, content } = await this.snapshot(request);
    const row = await this.prisma.scenario.create({ data: { ownerDigest: owner, ...content } });
    return toSavedScenario(row, version);
  }

  async update(owner: string, id: string, request: UpdateScenarioRequest): Promise<SavedScenario> {
    const { version, content } = await this.snapshot(request);
    // One statement checks the revision and writes, so two tabs cannot both win.
    const [row] = await this.prisma.scenario.updateManyAndReturn({
      where: { id, ownerDigest: owner, revision: request.revision },
      data: { ...content, revision: { increment: 1 } },
    });
    if (row) return toSavedScenario(row, version);

    const exists = await this.prisma.scenario.count({ where: { id, ownerDigest: owner } });
    if (exists === 0) throw scenarioNotFound();
    throw new ApiException(HttpStatus.CONFLICT, {
      code: 'scenario_changed',
      message:
        'This scenario was saved in another tab. Save yours as a new scenario, or reopen the latest version.',
    });
  }

  /** Recalculates on the server. Results sent by a browser are never stored. */
  private async snapshot(request: SaveScenarioRequest) {
    const ruleSet = await this.lenders.loadRuleSet();
    if (ruleSet.version !== request.rulesVersion) {
      throw new ApiException(HttpStatus.CONFLICT, {
        code: 'rules_changed',
        message: 'Lender rules have changed since you calculated. Calculate again, then save.',
      });
    }
    return {
      version: ruleSet.version,
      content: {
        name: request.name,
        schemaVersion: SCHEMA_VERSION,
        inputs: json(request.inputs),
        rules: json(ruleSet.rules),
        result: json(this.calculations.calculateWith(request.inputs, ruleSet)),
      },
    };
  }
}

function toSavedScenario(row: Scenario, currentRulesVersion: string): SavedScenario {
  if (row.schemaVersion !== SCHEMA_VERSION) {
    throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'scenario_unreadable',
      message: 'This scenario was saved in an older format and cannot be opened.',
    });
  }
  const calculation = row.result as unknown as CalculationResponse;
  return {
    id: row.id,
    name: row.name,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    calculation,
    rulesAreCurrent: calculation.rulesVersion === currentRulesVersion,
  };
}
