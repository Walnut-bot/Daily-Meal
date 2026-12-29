import { describe, expect, it } from 'vitest';

import { ALL_UNITS } from '@/domain/entities/unit';
import { measurementUnitSchema, positiveQuantitySchema } from '@/lib/validation/unit.schema';

describe('unit & quantity Zod validation schemas', () => {
  it('accepts every canonical MeasurementUnit from Domain', () => {
    for (const unit of ALL_UNITS) {
      expect(measurementUnitSchema.safeParse(unit).success).toBe(true);
    }
  });

  it('rejects unknown or unnormalized unit strings', () => {
    expect(measurementUnitSchema.safeParse('grammes').success).toBe(false);
    expect(measurementUnitSchema.safeParse('litres').success).toBe(false);
    expect(measurementUnitSchema.safeParse('').success).toBe(false);
  });

  it('enforces strictly positive finite quantities when known', () => {
    expect(positiveQuantitySchema.safeParse(0.5).success).toBe(true);
    expect(positiveQuantitySchema.safeParse(250).success).toBe(true);

    expect(positiveQuantitySchema.safeParse(0).success).toBe(false);
    expect(positiveQuantitySchema.safeParse(-3).success).toBe(false);
    expect(positiveQuantitySchema.safeParse(Number.NaN).success).toBe(false);
  });
});
