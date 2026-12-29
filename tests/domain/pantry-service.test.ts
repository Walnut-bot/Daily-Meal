import { describe, expect, it } from 'vitest';

import type { PantryItem } from '@/domain/entities/pantry-item';
import {
  combineKnownPantryQuantities,
  evaluateExpiration,
  filterPantryItems,
  formatIsoDateToFrench,
  parseFlexibleExpirationDate,
} from '@/domain/services/pantry-service';
import { pantryItemFormSchema } from '@/lib/validation/pantry.schema';

const SAMPLE_STOCK: PantryItem[] = [
  {
    id: 'p1',
    userId: 'u1',
    ingredientId: 'i-chicken',
    ingredientName: 'Pilon de poulet',
    ingredientCategory: 'meat_fish',
    quantity: { state: 'known', value: 6, unit: 'piece' },
    expirationDate: '2026-12-30',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  },
  {
    id: 'p2',
    userId: 'u1',
    ingredientId: 'i-corned',
    ingredientName: 'Corned-beef',
    ingredientCategory: 'meat_fish',
    quantity: { state: 'known', value: 340, unit: 'g' },
    expirationDate: '2028-06-01',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  },
  {
    id: 'p3',
    userId: 'u1',
    ingredientId: 'i-oil',
    ingredientName: 'Huile d’olive',
    ingredientCategory: 'condiments_spices',
    quantity: { state: 'unknown' },
    expirationDate: null,
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  },
  {
    id: 'p4',
    userId: 'u1',
    ingredientId: 'i-milk',
    ingredientName: 'Lait',
    ingredientCategory: 'dairy_eggs',
    quantity: { state: 'depleted' },
    expirationDate: '2026-12-27',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-28T10:00:00Z',
  },
];

describe('pantry-service & pantry Zod schema', () => {
  it('parses valid French and ISO dates and rejects impossible calendar dates', () => {
    expect(parseFlexibleExpirationDate('15/01/2027')).toBe('2027-01-15');
    expect(parseFlexibleExpirationDate('5/2/2027')).toBe('2027-02-05');
    expect(parseFlexibleExpirationDate('2027-03-20')).toBe('2027-03-20');
    expect(parseFlexibleExpirationDate('   ')).toBeNull();
    expect(parseFlexibleExpirationDate('31/02/2027')).toBe('INVALID');
    expect(formatIsoDateToFrench('2027-01-15')).toBe('15/01/2027');
  });

  it('evaluates expiration urgency accurately relative to reference date', () => {
    expect(evaluateExpiration('2026-12-27', '2026-12-28').urgency).toBe('expired');
    expect(evaluateExpiration('2026-12-28', '2026-12-28').urgency).toBe('expiring_today');
    expect(evaluateExpiration('2026-12-31', '2026-12-28').urgency).toBe('expiring_soon');
    expect(evaluateExpiration('2027-02-01', '2026-12-28').urgency).toBe('fresh');
    expect(evaluateExpiration(null, '2026-12-28').urgency).toBe('none');
  });

  it('combines compatible units accurately and refuses incompatible unit addition', () => {
    const massMerge = combineKnownPantryQuantities(
      { state: 'known', value: 500, unit: 'g' },
      { value: 1.5, unit: 'kg' },
    );
    expect(massMerge).toEqual({
      ok: true,
      merged: { state: 'known', value: 2000, unit: 'g' },
    });

    const volMerge = combineKnownPantryQuantities(
      { state: 'known', value: 1, unit: 'L' },
      { value: 25, unit: 'cl' },
    );
    expect(volMerge).toEqual({
      ok: true,
      merged: { state: 'known', value: 1.25, unit: 'L' },
    });

    const incompatible = combineKnownPantryQuantities(
      { state: 'known', value: 300, unit: 'g' },
      { value: 3, unit: 'piece' },
    );
    expect(incompatible.ok).toBe(false);
    if (!incompatible.ok) {
      expect(incompatible.reason).toBe('incompatible_units');
    }
  });

  it('filters stock by status, expiring items (excluding depleted), category and search', () => {
    const ref = '2026-12-28';

    // p4 est périmé mais marqué `depleted` -> ne doit pas polluer les alertes à consommer
    expect(
      filterPantryItems(SAMPLE_STOCK, { statusFilter: 'expiring' }, ref).map((i) => i.id),
    ).toEqual(['p1']);
    expect(
      filterPantryItems(SAMPLE_STOCK, { statusFilter: 'unknown' }, ref).map((i) => i.id),
    ).toEqual(['p3']);
    expect(
      filterPantryItems(SAMPLE_STOCK, { statusFilter: 'depleted' }, ref).map((i) => i.id),
    ).toEqual(['p4']);
    expect(
      filterPantryItems(SAMPLE_STOCK, { category: 'meat_fish', searchQuery: 'corned' }, ref).map(
        (i) => i.id,
      ),
    ).toEqual(['p2']);

    // En vue globale, l'élément épuisé (p4) apparaît en dernier
    const allSorted = filterPantryItems(SAMPLE_STOCK, { statusFilter: 'all' }, ref);
    expect(allSorted[allSorted.length - 1]?.id).toBe('p4');
  });

  it('validates PantryItemFormSchema across known, unknown and depleted states', () => {
    expect(
      pantryItemFormSchema.safeParse({
        ingredientId: 'i1',
        ingredientName: 'Petits pois',
        quantityState: 'known',
        quantityText: '400',
        unit: 'g',
        expirationDateText: '15/06/2027',
      }).success,
    ).toBe(true);

    expect(
      pantryItemFormSchema.safeParse({
        ingredientId: 'i2',
        ingredientName: 'Sel',
        quantityState: 'unknown',
        quantityText: '',
        unit: null,
        expirationDateText: '',
      }).success,
    ).toBe(true);

    // `known` sans quantité positive -> rejet
    expect(
      pantryItemFormSchema.safeParse({
        ingredientId: 'i1',
        ingredientName: 'Petits pois',
        quantityState: 'known',
        quantityText: '0',
        unit: 'g',
        expirationDateText: '',
      }).success,
    ).toBe(false);
  });
});
