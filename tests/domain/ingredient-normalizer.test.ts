import { describe, expect, it } from 'vitest';

import { normalizeIngredientName } from '@/domain/services/ingredient-normalizer';

describe('normalizeIngredientName', () => {
  it('lowercases, strips accents and expands ligatures (œ, æ)', () => {
    expect(normalizeIngredientName('Œufs')).toBe('oeuf');
    expect(normalizeIngredientName('Bœuf haché')).toBe('boeuf hache');
    expect(normalizeIngredientName('Crème fraîche épaisse')).toBe('creme fraiche epaisse');
  });

  it('singularizes regular French plural words token by token', () => {
    expect(normalizeIngredientName('Tomates cerises')).toBe('tomate cerise');
    expect(normalizeIngredientName('Poireaux')).toBe('poireau');
    expect(normalizeIngredientName('Choux')).toBe('chou');
    expect(normalizeIngredientName('Carottes')).toBe('carotte');
  });

  it('preserves invariable culinary singulars ending in s, x or z', () => {
    expect(normalizeIngredientName('Riz')).toBe('riz');
    expect(normalizeIngredientName('Riz basmati')).toBe('riz basmati');
    expect(normalizeIngredientName('Maïs')).toBe('mais');
    expect(normalizeIngredientName('Noix')).toBe('noix');
    expect(normalizeIngredientName('Pois chiches')).toBe('pois chiche');
    expect(normalizeIngredientName('Jus de citron')).toBe('jus de citron');
    expect(normalizeIngredientName('Radis')).toBe('radis');
    expect(normalizeIngredientName('Couscous')).toBe('couscous');
  });

  it('normalizes hyphens, apostrophes and extra whitespace', () => {
    expect(normalizeIngredientName("  Huile   d'olive  vierge  ")).toBe('huile d olive vierge');
    expect(normalizeIngredientName('Quatre-épices')).toBe('quatre epice');
    expect(normalizeIngredientName('   ')).toBe('');
  });
});
