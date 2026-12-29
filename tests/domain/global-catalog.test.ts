import { describe, expect, it } from 'vitest';

import { GLOBAL_INGREDIENTS_CATALOG } from '@/domain/data/global-ingredients-catalog';
import { normalizeIngredientName } from '@/domain/services/ingredient-normalizer';

describe('GLOBAL_INGREDIENTS_CATALOG (> 200 ingredients & synonyms)', () => {
  it('contains well over 200 distinct culinary ingredients with zero normalized_name collision', () => {
    expect(GLOBAL_INGREDIENTS_CATALOG.length).toBeGreaterThanOrEqual(240);

    const seenNames = new Map<string, string>();
    for (const item of GLOBAL_INGREDIENTS_CATALOG) {
      const norm = normalizeIngredientName(item.name);
      expect(norm.length).toBeGreaterThan(0);

      if (seenNames.has(norm)) {
        throw new Error(
          `Collision de normalized_name "${norm}" entre "${seenNames.get(norm)}" et "${item.name}"`,
        );
      }
      seenNames.set(norm, item.name);
    }
  });

  it('has unique normalized aliases that never collide with other aliases or canonical names', () => {
    const canonicalNames = new Set(
      GLOBAL_INGREDIENTS_CATALOG.map((i) => normalizeIngredientName(i.name)),
    );
    const seenAliases = new Map<string, string>();

    let totalAliases = 0;
    for (const item of GLOBAL_INGREDIENTS_CATALOG) {
      for (const alias of item.aliases ?? []) {
        totalAliases += 1;
        const normAlias = normalizeIngredientName(alias);
        expect(normAlias.length).toBeGreaterThan(0);

        if (canonicalNames.has(normAlias)) {
          throw new Error(
            `L'alias "${alias}" (${normAlias}) de "${item.name}" entre en collision avec un ingrédient canonique`,
          );
        }
        if (seenAliases.has(normAlias)) {
          throw new Error(
            `Collision d'alias "${normAlias}" entre "${seenAliases.get(normAlias)}" et "${alias}"`,
          );
        }
        seenAliases.set(normAlias, alias);
      }
    }

    expect(totalAliases).toBeGreaterThanOrEqual(70);
  });

  it('includes all specific ingredients requested by the user', () => {
    const normalizedSet = new Set(
      GLOBAL_INGREDIENTS_CATALOG.map((i) => normalizeIngredientName(i.name)),
    );

    expect(normalizedSet.has(normalizeIngredientName('Petits pois'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Corned-beef'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Maïs doux'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Poulet entier'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Blanc de poulet'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Cuisse de poulet'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Haut de cuisse de poulet'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Pilon de poulet'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Aile de poulet'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Poulet fumé'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Tilapia'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Cabillaud'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Dorade'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Sardines en boîte'))).toBe(true);
    expect(normalizedSet.has(normalizeIngredientName('Poisson fumé'))).toBe(true);
  });
});
