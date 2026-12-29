import type { Difficulty, Recipe, RecipeStep } from '../entities/recipe';
import type { MeasurementUnit } from '../entities/unit';

export interface RecipeListFilters {
  includeDrafts?: boolean | undefined;
}

export type RecipeImageChange =
  { kind: 'keep' } | { kind: 'upload'; localUri: string } | { kind: 'remove' };

export interface UpsertRecipeIngredientInput {
  ingredientId: string;
  quantity: number | null;
  unit: MeasurementUnit | null;
  isOptional: boolean;
}

export interface UpsertRecipeInput {
  id?: string | undefined;
  userId: string;
  title: string;
  description: string | null;
  preparationTimeMinutes: number | null;
  cookingTimeMinutes: number | null;
  servings: number | null;
  difficulty: Difficulty | null;
  instructions: RecipeStep[];
  ingredients: UpsertRecipeIngredientInput[];
  isDraft: boolean;
  imageChange?: RecipeImageChange | undefined;
}

export interface RecipeRepository {
  listForUser(userId: string, filters?: RecipeListFilters): Promise<Recipe[]>;
  getById(userId: string, recipeId: string): Promise<Recipe | null>;
  save(input: UpsertRecipeInput): Promise<Recipe>;
  delete(userId: string, recipeId: string): Promise<void>;
}
