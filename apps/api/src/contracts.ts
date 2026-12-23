/**
 * Shapes shared by the API and the web app. Types only: the web app imports
 * them with `import type`, so no server code can reach the browser bundle.
 *
 * Money travels as a decimal string ("5660.01") to avoid binary rounding.
 */
export type ApplicantType = 'single' | 'couple';

export type PayPeriod = 'week' | 'fortnight' | 'month' | 'year';
/** Amounts that people may know by the week, fortnight, month or year. */
export type PeriodField =
  'netMonthly' | 'grossAnnual' | 'rentMonthly' | 'livingMonthly' | 'repaymentsMonthly';

export interface EnteredAmount {
  amount: string;
  per: PayPeriod;
}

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
  /**
   * Amounts typed in another pay period, kept so the form can show them again.
   * The API works out the matching field above from these, so they always agree.
   */
  enteredAs?: Partial<Record<PeriodField, EnteredAmount>>;
}

export type InputField = Exclude<keyof ScenarioInputs, 'enteredAs'>;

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

/** Percentages and amounts are typed text, such as "6.09". The API checks and converts them. */
export interface SaveLenderRequest {
  /** The rules the edit was based on, so a newer change is not overwritten. */
  rulesVersion: string;
  name: string;
  interestRate: string;
  buffer: string;
  rentShare: string;
  cardCommitment: string;
  minExpenseSingle: string;
  minExpenseCouple: string;
  minPerDependant: string;
  maxDtiMultiple: string;
}

export type LenderNumber = Exclude<keyof SaveLenderRequest, 'rulesVersion' | 'name'>;

/** A form filled in from a description. Nothing is saved until a person sends it as a SaveLenderRequest. */
export interface LenderDraft {
  action: 'add' | 'change';
  /** The lender being changed, or the one a new lender was copied from. */
  basedOn: { key: string; name: string } | null;
  values: Omit<SaveLenderRequest, 'rulesVersion'>;
  /** The words each value came from, copied from the description. */
  found: Partial<Record<LenderNumber, string>>;
  /** What was left out, and why. */
  notes: string[];
  /** The rules the draft was based on. */
  rules: LenderRules;
  trace: AnswerTrace;
}

export interface LenderRules {
  rules: LenderRule[];
  rulesVersion: string;
  /** False when the server has no admin password. */
  canEdit: boolean;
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

export interface AskRequest {
  question: string;
  /** The calculation on screen, which every answer starts from. */
  inputs: ScenarioInputs;
  rulesVersion: string;
}

export type AnswerKind = 'explain' | 'what_if' | 'constraints' | 'clarify' | 'decline';

export interface InputChange {
  field: InputField;
  from: string;
  to: string;
}

/** One lender's figures behind an answer. Always from the calculator. */
export interface LenderEvidence {
  lenderKey: string;
  lenderName: string;
  maximum: string;
  limit: LimitType;
  limitsTied: boolean;
  /** Signed difference from the calculation on screen. "0.00" when nothing was changed. */
  change: string;
}

/** A change the assistant tested to show what holds a client back. */
export interface Experiment {
  label: string;
  changes: InputChange[];
  lenders: LenderEvidence[];
}

export interface AskResponse {
  kind: AnswerKind;
  /** Paragraphs written by the API from its own figures, never by the model. */
  answer: string[];
  /** What was assumed or left unchanged, in plain words. */
  notes: string[];
  changes: InputChange[];
  lenders: LenderEvidence[];
  /** The whole recalculation, when the question changed an input. */
  variant: CalculationResponse | null;
  /** Signed change in the highest maximum across lenders. */
  highestChange: string | null;
  experiments: Experiment[];
  /** Follow-up questions that will work as written. */
  suggestions: string[];
  trace: AnswerTrace;
}

/** How the answer was produced, so a broker or reviewer can check it. */
export interface AnswerTrace {
  tool: string;
  provider: string;
  model: string;
  promptVersion: string;
  /** Requests sent to AI providers, including failed ones. */
  attempts: number;
  durationMs: number;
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
