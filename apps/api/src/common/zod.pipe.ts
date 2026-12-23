import { Injectable, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ApiException } from './api-exception.ts';
import { fieldErrors } from './inputs.schema.ts';

/** Validates a request body and turns failures into field-level 400 errors. */
@Injectable()
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw ApiException.invalid(fieldErrors(result.error));
    return result.data;
  }
}
