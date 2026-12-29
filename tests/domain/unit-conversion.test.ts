import { describe, expect, it } from 'vitest';

import {
  areUnitsCompatible,
  convertQuantity,
  getUnitDimension,
} from '@/domain/services/unit-conversion';

describe('unit-conversion service', () => {
  describe('getUnitDimension', () => {
    it('classifies mass, volume, count and culinary units accurately', () => {
      expect(getUnitDimension('mg')).toBe('mass');
      expect(getUnitDimension('g')).toBe('mass');
      expect(getUnitDimension('kg')).toBe('mass');

      expect(getUnitDimension('ml')).toBe('volume');
      expect(getUnitDimension('cl')).toBe('volume');
      expect(getUnitDimension('dl')).toBe('volume');
      expect(getUnitDimension('L')).toBe('volume');

      expect(getUnitDimension('piece')).toBe('count');
      expect(getUnitDimension('cac')).toBe('culinary');
      expect(getUnitDimension('cas')).toBe('culinary');
      expect(getUnitDimension('pincee')).toBe('culinary');
    });
  });

  describe('areUnitsCompatible', () => {
    it('allows conversions within mass family', () => {
      expect(areUnitsCompatible('kg', 'g')).toBe(true);
      expect(areUnitsCompatible('g', 'mg')).toBe(true);
      expect(areUnitsCompatible('mg', 'kg')).toBe(true);
    });

    it('allows conversions within volume family', () => {
      expect(areUnitsCompatible('L', 'ml')).toBe(true);
      expect(areUnitsCompatible('cl', 'ml')).toBe(true);
      expect(areUnitsCompatible('dl', 'L')).toBe(true);
    });

    it('allows identical count or culinary units', () => {
      expect(areUnitsCompatible('piece', 'piece')).toBe(true);
      expect(areUnitsCompatible('cas', 'cas')).toBe(true);
      expect(areUnitsCompatible('cac', 'cac')).toBe(true);
      expect(areUnitsCompatible('pincee', 'pincee')).toBe(true);
    });

    it('rejects incompatible dimensions and different culinary units', () => {
      expect(areUnitsCompatible('g', 'piece')).toBe(false);
      expect(areUnitsCompatible('kg', 'L')).toBe(false);
      expect(areUnitsCompatible('g', 'ml')).toBe(false);
      expect(areUnitsCompatible('cas', 'ml')).toBe(false);
      expect(areUnitsCompatible('cas', 'g')).toBe(false);
      expect(areUnitsCompatible('cas', 'cac')).toBe(false);
    });
  });

  describe('convertQuantity', () => {
    it('converts compatible mass units without floating-point artifacts', () => {
      expect(convertQuantity(1, 'kg', 'g')).toBe(1000);
      expect(convertQuantity(250, 'g', 'kg')).toBe(0.25);
      expect(convertQuantity(0.3, 'kg', 'g')).toBe(300);
      expect(convertQuantity(500, 'mg', 'g')).toBe(0.5);
    });

    it('converts compatible volume units accurately', () => {
      expect(convertQuantity(1.5, 'L', 'ml')).toBe(1500);
      expect(convertQuantity(25, 'cl', 'ml')).toBe(250);
      expect(convertQuantity(200, 'ml', 'cl')).toBe(20);
      expect(convertQuantity(5, 'dl', 'L')).toBe(0.5);
    });

    it('returns identical value when units match', () => {
      expect(convertQuantity(4, 'piece', 'piece')).toBe(4);
      expect(convertQuantity(2, 'cas', 'cas')).toBe(2);
      expect(convertQuantity(0, 'g', 'kg')).toBe(0);
    });

    it('returns null when units are incompatible', () => {
      expect(convertQuantity(200, 'g', 'piece')).toBeNull();
      expect(convertQuantity(500, 'ml', 'g')).toBeNull();
      expect(convertQuantity(2, 'cas', 'cac')).toBeNull();
    });

    it('throws RangeError for negative or non-finite values', () => {
      expect(() => convertQuantity(-5, 'g', 'kg')).toThrow(RangeError);
      expect(() => convertQuantity(Number.NaN, 'g', 'kg')).toThrow(RangeError);
      expect(() => convertQuantity(Number.POSITIVE_INFINITY, 'g', 'kg')).toThrow(RangeError);
    });
  });
});
