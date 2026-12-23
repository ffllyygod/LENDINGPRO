/**
 * Shapes shared by the API and the web app. Types only: the web app imports
 * them with `import type`, so no server code can reach the browser bundle.
 *
 * Money travels as a decimal string ("5660.01") to avoid binary rounding.
 */
export type ApplicantType = 'single' | 'couple';

export interface ScenarioInputs {
  applicantType: ApplicantType;
  dependants: number;
  netMonthly: string;
  grossAnnual: string;
  rentMonthly: string;
  livingMonthly: string;
  repaymentsMonthly: string;
  loanBalances: string;
  cardLimits: string;
  termYears: number;
}

export interface LenderRule {
  key: string;
  name: string;
  /** Basis points: 609 is 6.09%. */
  interestRateBp: number;
  bufferBp: number;
  rentShareBp: number;
  cardCommitmentBp: number;
  minExpenseSingle: string;
  minExpenseCouple: string;
  minPerDependant: string;
  maxDtiMultiple: string;
}

export type LimitType = 'servicing' | 'dti';

/** Why a maximum is $0. More than one can apply. */
export type ZeroReason = 'no_surplus' | 'dti_exhausted' | 'under_1000';

export interface LenderResult {
  lenderKey: string;
  lenderName: string;
  maximum: string;
  monthlyRepayment: string;
  limit: LimitType;
  /** True when both limits are exactly equal. `limit` is then "servicing". */
  limitsTied: boolean;
  zeroReasons: ZeroReason[];

  interestRateBp: number;
  assessmentRateBp: number;
  rentShareBp: number;
  cardCommitmentBp: number;

  minimumExpenses: string;
  declaredExpenses: string;
  expensesUsed: string;
  expensesSource: 'declared' | 'minimum';

  netIncome: string;
  countedRent: string;
  existingRepayments: string;
  cardCommitment: string;
  /** Signed: a negative surplus is kept so it can be explained. */
  surplus: string;

  servicingLimit: string;
  maxDtiMultiple: string;
  /** Signed: before the floor at zero. */
  dtiLimitRaw: string;
  dtiLimit: string;
}

export interface CalculationResponse {
  inputs: ScenarioInputs;
  /** Changes whenever a lender rule or the formula changes. */
  rulesVersion: string;
  results: LenderResult[];
  highestMaximum: string;
  /** Every lender sharing the highest positive maximum. Empty when all are $0. */
  leaderKeys: string[];
}

export interface SaveScenarioRequest {
  name: string;
  inputs: ScenarioInputs;
  /** From the calculation on screen. The save fails if the rules have changed since. */
  rulesVersion: string;
}

export interface UpdateScenarioRequest extends SaveScenarioRequest {
  /** The revision being edited. The update fails if another tab saved first. */
  revision: number;
}

export interface SavedScenario {
  id: string;
  name: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  /** Exactly what was saved, even if lender rules changed later. */
  calculation: CalculationResponse;
  rulesAreCurrent: boolean;
}

export interface ScenarioSummary {
  id: string;
  name: string;
  updatedAt: string;
  highestMaximum: string;
}

export interface FieldError {
  path: string;
  message: string;
}

export interface ApiError {
  code: string;
  message: string;
  fields?: FieldError[];
}
