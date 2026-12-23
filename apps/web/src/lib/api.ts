import type {
  ApiError,
  CalculationResponse,
  FieldError,
  SavedScenario,
  SaveScenarioRequest,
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

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    payload = await response.json();
  } catch {
    throw new ApiFailure(
      'unreachable',
      'The calculator can\u2019t be reached. Check your connection and try again.',
    );
  }
  if (response.ok) return payload as T;
  if (isApiError(payload)) throw new ApiFailure(payload.code, payload.message, payload.fields);
  throw new ApiFailure('unreachable', 'The calculator is not responding. Try again in a moment.');
}

export const api = {
  health: () => call<{ status: string }>('GET', 'health'),
  calculate: (inputs: unknown) => call<CalculationResponse>('POST', 'calculations', inputs),
  listScenarios: () => call<ScenarioSummary[]>('GET', 'scenarios'),
  openScenario: (id: string) => call<SavedScenario>('GET', `scenarios/${id}`),
  createScenario: (request: SaveScenarioRequest) => call<SavedScenario>('POST', 'scenarios', request),
  updateScenario: (id: string, request: UpdateScenarioRequest) =>
    call<SavedScenario>('PUT', `scenarios/${id}`, request),
};
