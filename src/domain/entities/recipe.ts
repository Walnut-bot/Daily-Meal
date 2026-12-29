import type { MeasurementUnit } from './unit';

export const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTY_LEVELS)[number];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Facile',
  medium: 'Moyen',
  hard: 'Difficile',
};

export interface RecipeStep {
  order: number;
  instruction: string;
}

export interface RecipeIngredient {
  id: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number | null;
  unit: MeasurementUnit | null;
  isOptional: boolean;
}

export interface Recipe {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  preparationTimeMinutes: number | null;
  cookingTimeMinutes: number | null;
  servings: number | null;
  difficulty: Difficulty | null;
  instructions: RecipeStep[];
  ingredients: RecipeIngredient[];
  imageUrl: string | null;
  /**
   * Un brouillon (`isDraft === true`) peut être sauvegardé de manière incomplète
   * mais est systématiquement exclu du moteur de recommandation et du planning auto.
   */
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}
