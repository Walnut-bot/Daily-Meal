import {
  type Ingredient,
  INGREDIENT_CATEGORIES,
  type IngredientCategory,
} from '@/domain/entities/ingredient';
import type { PantryItem, PantryQuantity } from '@/domain/entities/pantry-item';
import {
  MEAL_TYPES,
  type MealPlan,
  type MealPlanEntry,
  type MealType,
} from '@/domain/entities/planning';
import {
  type Difficulty,
  DIFFICULTY_LEVELS,
  type Recipe,
  type RecipeIngredient,
  type RecipeStep,
} from '@/domain/entities/recipe';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { isMeasurementUnit, type MeasurementUnit } from '@/domain/entities/unit';

import type { Database, Json } from './database.types';

type IngredientRow = Database['public']['Tables']['ingredients']['Row'];
type RecipeRow = Database['public']['Tables']['recipes']['Row'];
type RecipeIngredientRow = Database['public']['Tables']['recipe_ingredients']['Row'];
type PantryItemRow = Database['public']['Tables']['pantry_items']['Row'];
type MealPlanRow = Database['public']['Tables']['meal_plans']['Row'];
type MealPlanEntryRow = Database['public']['Tables']['meal_plan_entries']['Row'];
type ShoppingListItemRow = Database['public']['Tables']['shopping_list_items']['Row'];

export function toIngredientCategory(raw: string): IngredientCategory {
  return (INGREDIENT_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as IngredientCategory)
    : 'other';
}

export function toNullableUnit(raw: string | null): MeasurementUnit | null {
  if (!raw) return null;
  return isMeasurementUnit(raw) ? raw : null;
}

export function toNullableDifficulty(raw: string | null): Difficulty | null {
  if (!raw) return null;
  return (DIFFICULTY_LEVELS as readonly string[]).includes(raw) ? (raw as Difficulty) : null;
}

export function parseRecipeStepsJson(raw: Json): RecipeStep[] {
  if (!Array.isArray(raw)) return [];

  const steps: RecipeStep[] = [];
  raw.forEach((item, index) => {
    if (typeof item === 'string' && item.trim().length > 0) {
      steps.push({ order: index + 1, instruction: item.trim() });
      return;
    }
    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      const instruction =
        typeof item.instruction === 'string'
          ? item.instruction.trim()
          : typeof item.text === 'string'
            ? item.text.trim()
            : '';
      if (instruction.length > 0) {
        const order =
          typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : index + 1;
        steps.push({ order, instruction });
      }
    }
  });

  return steps
    .sort((a, b) => a.order - b.order)
    .map((step, idx) => ({ order: idx + 1, instruction: step.instruction }));
}

export function mapIngredientRow(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    normalizedName: row.normalized_name,
    category: toIngredientCategory(row.category),
    defaultUnit: toNullableUnit(row.default_unit),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface RecipeIngredientJoinedRow extends RecipeIngredientRow {
  ingredients: {
    id: string;
    name: string;
  } | null;
}

export function mapRecipeIngredientRow(row: RecipeIngredientJoinedRow): RecipeIngredient {
  return {
    id: row.id,
    ingredientId: row.ingredient_id,
    ingredientName: row.ingredients?.name ?? 'Ingrédient',
    quantity: row.quantity,
    unit: toNullableUnit(row.unit),
    isOptional: row.is_optional,
  };
}

export function mapRecipeRow(
  row: RecipeRow,
  ingredientRows: readonly RecipeIngredientJoinedRow[],
  resolvedImageUrl: string | null,
): Recipe {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    preparationTimeMinutes: row.preparation_time,
    cookingTimeMinutes: row.cooking_time,
    servings: row.servings,
    difficulty: toNullableDifficulty(row.difficulty),
    instructions: parseRecipeStepsJson(row.instructions),
    ingredients: ingredientRows.map(mapRecipeIngredientRow),
    imageUrl: resolvedImageUrl,
    isDraft: row.is_draft,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export interface PantryItemJoinedRow extends PantryItemRow {
  ingredients: {
    id: string;
    name: string;
    category: string;
  } | null;
}

export function mapPantryItemRow(row: PantryItemJoinedRow): PantryItem {
  const unit = toNullableUnit(row.unit);
  let quantity: PantryQuantity;

  if (row.quantity_state === 'depleted') {
    quantity = { state: 'depleted' };
  } else if (
    row.quantity_state === 'known' &&
    row.quantity !== null &&
    row.quantity > 0 &&
    unit !== null
  ) {
    quantity = {
      state: 'known',
      value: row.quantity,
      unit,
    };
  } else {
    quantity = { state: 'unknown' };
  }

  return {
    id: row.id,
    userId: row.user_id,
    ingredientId: row.ingredient_id,
    ingredientName: row.ingredients?.name ?? 'Ingrédient',
    ingredientCategory: toIngredientCategory(row.ingredients?.category ?? 'other'),
    quantity,
    expirationDate: row.expiration_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toMealType(raw: string): MealType {
  return (MEAL_TYPES as readonly string[]).includes(raw) ? (raw as MealType) : 'dinner';
}

export function mapMealPlanRow(row: MealPlanRow): MealPlan {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMealPlanEntryRow(row: MealPlanEntryRow): MealPlanEntry {
  return {
    id: row.id,
    mealPlanId: row.meal_plan_id,
    recipeId: row.recipe_id,
    mealDate: row.meal_date,
    mealType: toMealType(row.meal_type),
    servings: row.servings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ShoppingListItemJoinedRow extends ShoppingListItemRow {
  ingredients: {
    id: string;
    name: string;
    category: string;
  } | null;
}

export function mapShoppingListItemRow(row: ShoppingListItemJoinedRow): ShoppingListItem {
  const displayName =
    row.custom_label?.trim() || row.ingredients?.name?.trim() || 'Article de courses';
  const category = row.ingredients
    ? toIngredientCategory(row.ingredients.category)
    : ('other' as IngredientCategory);

  return {
    id: row.id,
    userId: row.user_id,
    ingredientId: row.ingredient_id,
    customLabel: row.custom_label,
    displayName,
    category,
    quantity: row.quantity,
    unit: toNullableUnit(row.unit),
    isPurchased: row.is_purchased,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
