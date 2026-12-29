import type { Ingredient, IngredientCategory } from '../entities/ingredient';
import type { MeasurementUnit } from '../entities/unit';

export interface CreatePersonalIngredientInput {
  userId: string;
  name: string;
  category: IngredientCategory;
  defaultUnit: MeasurementUnit | null;
}

export interface IngredientRepository {
  /**
   * Recherche dans le catalogue global (`user_id IS NULL`), les synonymes (`ingredient_aliases`)
   * et les ingrédients personnels de l'utilisateur (`user_id = userId`).
   */
  searchForUser(userId: string, query: string, limit?: number): Promise<Ingredient[]>;
  findByNormalizedName(userId: string, normalizedName: string): Promise<Ingredient | null>;
  getById(userId: string, ingredientId: string): Promise<Ingredient | null>;
  createPersonalIngredient(input: CreatePersonalIngredientInput): Promise<Ingredient>;
}
