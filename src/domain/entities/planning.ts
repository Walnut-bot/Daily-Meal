export const MEAL_TYPES = ['lunch', 'dinner'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export interface MealPlan {
  id: string;
  userId: string;
  name: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface MealPlanEntry {
  id: string;
  mealPlanId: string;
  recipeId: string;
  mealDate: string;
  mealType: MealType;
  servings: number;
  createdAt: string;
  updatedAt: string;
}
