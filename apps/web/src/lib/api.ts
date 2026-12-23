import type {
  ApiError,
  AskRequest,
  AskResponse,
  CalculationResponse,
  FieldError,
  LenderChange,
  LenderDraft,
  LenderRules,
  SavedScenario,
  SaveLenderRequest,
  SaveScenarioRequest,
  ScenarioComparison,
  ScenarioSummary,
  UpdateScenarioRequest,
} from '@api/contracts';

/** A failed request, with a message that is ready to show. */
export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields: FieldError[] = [],
  ) {
    super(message);
  }
}

const isApiError = (body: unknown): body is ApiError =>
  typeof body === 'object' && body !== null && 'code' in body && 'message' in body;

// The free host can take about a minute to wake, so requests wait longer than usual.
const TIMEOUT_MS = 90_000;
/** While it wakes, the host may also answer for the API with one of these. */
const HOST_ERRORS = [502, 503, 504];
const RETRY_EVERY_MS = 3_000;

interface Options {
  cancel?: AbortSignal;
  password?: string;
  /** Asks again while the host is waking the API. Only for requests that change nothing. */
  waitForServer?: boolean;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  { cancel, password, waitForServer = false }: Options = {},
): Promise<T> {
  // Browsers refuse to send other characters in a header, and no password has them.
  if (password !== undefined && !/^[\x20-\x7e]*$/.test(password)) {
    throw new ApiFailure('wrong_password', 'That password is not right.');
  }
  let response: Response;
  let payload: unknown;
  // Written by hand because AbortSignal.any is missing from some browsers Next.js supports.
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, TIMEOUT_MS);
  if (cancel?.aborted) stop();
  cancel?.addEventListener('abort', stop);
  const giveUpAt = Date.now() + TIMEOUT_MS;
  try {
    for (;;) {
      response = await fetch(`/api/${path}`, {
        method,
        signal: controller.signal,
        ...(body !== undefined && {
          headers: {
            'Content-Type': 'application/json',
            ...(password !== undefined && { 'X-Admin-Password': password }),
          },
          body: JSON.stringify(body),
        }),
      });
      // The host answers with a page of its own, which is not JSON.
      payload = await response.json().catch(() => null);
      controller.signal.throwIfAborted();
      const isWaking = HOST_ERRORS.includes(response.status) && !isApiError(payload);
      if (!waitForServer || !isWaking || Date.now() + RETRY_EVERY_MS > giveUpAt) break;
      await wait(RETRY_EVERY_MS);
    }
  } catch {
    throw new ApiFailure(
      'unreachable',
      'The calculator can\u2019t be reached. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener('abort', stop);
  }
  if (response.ok && payload !== null) return payload as T;
  if (isApiError(payload)) throw new ApiFailure(payload.code, payload.message, payload.fields);
  throw new ApiFailure('unreachable', 'The calculator is not responding. Try again in a moment.');
}

export const api = {
  lenderRules: () => call<LenderRules>('GET', 'lenders', undefined, { waitForServer: true }),
  unlockLenders: (password: string) => call<LenderRules>('POST', 'lenders/unlock', {}, { password }),
  describeLender: (description: string, password: string) =>
    call<LenderDraft>('POST', 'lenders/draft', { description }, { password }),
  addLender: (lender: SaveLenderRequest, password: string) =>
    call<LenderRules>('POST', 'lenders', lender, { password }),
  updateLender: (key: string, lender: SaveLenderRequest, password: string) =>
    call<LenderRules>('PUT', `lenders/${encodeURIComponent(key)}`, lender, { password }),
  removeLender: (key: string, rulesVersion: string, password: string) =>
    call<LenderRules>('DELETE', `lenders/${encodeURIComponent(key)}`, { rulesVersion }, { password }),
  lenderHistory: () => call<LenderChange[]>('GET', 'lenders/history'),
  undoLenderChange: (id: number, rulesVersion: string, password: string) =>
    call<LenderRules>('POST', `lenders/history/${id}/undo`, { rulesVersion }, { password }),
  health: () => call<{ status: string }>('GET', 'health', undefined, { waitForServer: true }),
  calculate: (inputs: unknown) =>
    call<CalculationResponse>('POST', 'calculations', inputs, { waitForServer: true }),
  listScenarios: () => call<ScenarioSummary[]>('GET', 'scenarios', undefined, { waitForServer: true }),
  openScenario: (id: string) => call<SavedScenario>('GET', `scenarios/${id}`),
  compareScenarios: (first: string, second: string) =>
    call<ScenarioComparison>('GET', `scenarios/compare?first=${first}&second=${second}`),
  createScenario: (request: SaveScenarioRequest) => call<SavedScenario>('POST', 'scenarios', request),
  updateScenario: (id: string, request: UpdateScenarioRequest) =>
    call<SavedScenario>('PUT', `scenarios/${id}`, request),
  ask: (request: AskRequest, cancel: AbortSignal) =>
    call<AskResponse>('POST', 'assistant/questions', request, { cancel }),
};
