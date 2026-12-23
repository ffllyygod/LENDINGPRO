import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../common/api-exception.ts';

/** The same answer for a missing scenario and someone else's, so neither can be probed. */
export function scenarioNotFound(): ApiException {
  return new ApiException(HttpStatus.NOT_FOUND, {
    code: 'scenario_not_found',
    message: 'This scenario does not exist or was saved in another browser.',
  });
}
