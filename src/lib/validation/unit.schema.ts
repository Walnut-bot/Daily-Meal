import { z } from 'zod';

import {
  ALL_UNITS,
  COUNT_UNITS,
  CULINARY_UNITS,
  MASS_UNITS,
  type MeasurementUnit,
  VOLUME_UNITS,
} from '@/domain/entities/unit';

export const massUnitSchema = z.enum(MASS_UNITS);
export const volumeUnitSchema = z.enum(VOLUME_UNITS);
export const countUnitSchema = z.enum(COUNT_UNITS);
export const culinaryUnitSchema = z.enum(CULINARY_UNITS);

export const measurementUnitSchema = z.enum(
  ALL_UNITS as unknown as [MeasurementUnit, ...MeasurementUnit[]],
);

export const positiveQuantitySchema = z
  .number({ message: 'La quantité doit être un nombre.' })
  .finite('La quantité doit être un nombre fini.')
  .positive('La quantité doit être strictement supérieure à 0.');
