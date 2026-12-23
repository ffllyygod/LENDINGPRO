import type { InputChange, ScenarioInputs } from '../contracts.ts';

/** Every client detail that differs, in the order of the form. */
export function listChanges(from: ScenarioInputs, to: ScenarioInputs): InputChange[] {
  return (Object.keys(from) as (keyof ScenarioInputs)[])
    .filter((field) => field !== 'enteredAs')
    .filter((field) => String(from[field]) !== String(to[field]))
    .map((field) => ({ field, from: String(from[field]), to: String(to[field]) }));
}
