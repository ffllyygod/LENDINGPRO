import type { CalculationResponse } from '@api/contracts';
import type { Draft } from './draft';

export interface SavedRef {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  draft: Draft;
}

export interface Work {
  draft: Draft;
  name: string;
  calculation: CalculationResponse | null;
  saved: SavedRef | null;
  rulesAreCurrent: boolean;
}

/**
 * The calculator's work while someone visits the lender rules and comes back.
 * It lives in memory only, so client details are never written to the browser's
 * storage. Only effects write here, and those never run on the server.
 */
let kept: Work | null = null;

export const keepWork = (work: Work) => {
  kept = work;
};
export const keptWork = () => kept;
