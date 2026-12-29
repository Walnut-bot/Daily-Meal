import type { SupabaseClient } from '@supabase/supabase-js';

import type { Recipe } from '@/domain/entities/recipe';
import type {
  RecipeListFilters,
  RecipeRepository,
  UpsertRecipeInput,
} from '@/domain/ports/recipe-repository';
import { prepareImageForUpload, readLocalUriAsArrayBuffer } from '@/lib/images/image-preparation';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { buildRepositoryError } from './errors';
import { mapRecipeRow, type RecipeIngredientJoinedRow } from './mappers';

const RECIPE_IMAGES_BUCKET = 'recipe-images';
const SIGNED_URL_TTL_SECONDS = 3600;

interface RawRecipeWithIngredients {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  preparation_time: number | null;
  cooking_time: number | null;
  servings: number | null;
  difficulty: string | null;
  instructions: Database['public']['Tables']['recipes']['Row']['instructions'];
  image_url: string | null;
  is_draft: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  recipe_ingredients: RecipeIngredientJoinedRow[] | null;
}

const RECIPE_SELECT_QUERY = `
  *,
  recipe_ingredients (
    *,
    ingredients (
      id,
      name
    )
  )
`;

function isRemoteHttpUrl(value: string): boolean {
  return value.startsWith('http://') || value.startsWith('https://');
}

export class SupabaseRecipeRepository implements RecipeRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  private async resolveSignedImageUrls(
    storagePaths: readonly (string | null)[],
  ): Promise<Map<string, string>> {
    const validPaths = Array.from(
      new Set(
        storagePaths.filter(
          (p): p is string => typeof p === 'string' && p.length > 0 && !isRemoteHttpUrl(p),
        ),
      ),
    );

    const urlMap = new Map<string, string>();
    if (validPaths.length === 0) {
      return urlMap;
    }

    const { data } = await this.client.storage
      .from(RECIPE_IMAGES_BUCKET)
      .createSignedUrls(validPaths, SIGNED_URL_TTL_SECONDS);

    for (const entry of data ?? []) {
      if (entry.path && entry.signedUrl) {
        urlMap.set(entry.path, entry.signedUrl);
      }
    }

    return urlMap;
  }

  private async uploadRecipePhoto(
    userId: string,
    recipeId: string,
    localUri: string,
  ): Promise<string> {
    const prepared = await prepareImageForUpload(localUri);
    const buffer = await readLocalUriAsArrayBuffer(prepared.uri);
    const objectPath = `${userId}/${recipeId}-${Date.now()}.jpg`;

    const { error } = await this.client.storage
      .from(RECIPE_IMAGES_BUCKET)
      .upload(objectPath, buffer, {
        contentType: prepared.mimeType,
        upsert: true,
      });

    if (error) {
      throw new Error("Échec de l'envoi de la photo de la recette.");
    }

    return objectPath;
  }

  private async removeStoragePathIfOwned(
    userId: string,
    storagePath: string | null,
  ): Promise<void> {
    if (!storagePath || isRemoteHttpUrl(storagePath)) return;
    if (!storagePath.startsWith(`${userId}/`)) return;

    await this.client.storage.from(RECIPE_IMAGES_BUCKET).remove([storagePath]);
  }

  async listForUser(userId: string, filters?: RecipeListFilters): Promise<Recipe[]> {
    let query = this.client
      .from('recipes')
      .select(RECIPE_SELECT_QUERY)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (filters?.includeDrafts === false) {
      query = query.eq('is_draft', false);
    }

    const { data, error } = await query;

    if (error) {
      throw buildRepositoryError('Impossible de charger vos recettes personnelles.', error);
    }

    const rows = (data ?? []) as unknown as RawRecipeWithIngredients[];
    const signedMap = await this.resolveSignedImageUrls(rows.map((r) => r.image_url));

    return rows.map((row) => {
      const resolvedUrl = row.image_url
        ? isRemoteHttpUrl(row.image_url)
          ? row.image_url
          : (signedMap.get(row.image_url) ?? null)
        : null;
      return mapRecipeRow(row, row.recipe_ingredients ?? [], resolvedUrl);
    });
  }

  async getById(userId: string, recipeId: string): Promise<Recipe | null> {
    const { data, error } = await this.client
      .from('recipes')
      .select(RECIPE_SELECT_QUERY)
      .eq('id', recipeId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    const row = data as unknown as RawRecipeWithIngredients;
    const signedMap = await this.resolveSignedImageUrls([row.image_url]);
    const resolvedUrl = row.image_url
      ? isRemoteHttpUrl(row.image_url)
        ? row.image_url
        : (signedMap.get(row.image_url) ?? null)
      : null;

    return mapRecipeRow(row, row.recipe_ingredients ?? [], resolvedUrl);
  }

  async save(input: UpsertRecipeInput): Promise<Recipe> {
    // Déduplication préventive par ingredientId pour respecter la contrainte UNIQUE (recipe_id, ingredient_id)
    const dedupedIngredients = Array.from(
      new Map(input.ingredients.map((item) => [item.ingredientId, item])).values(),
    );

    const normalizedSteps = input.instructions
      .map((s) => s.instruction.trim())
      .filter((text) => text.length > 0)
      .map((instruction, idx) => ({ order: idx + 1, instruction }));

    let previousStoragePath: string | null = null;
    if (input.id) {
      const { data: existingRow } = await this.client
        .from('recipes')
        .select('image_url')
        .eq('id', input.id)
        .eq('user_id', input.userId)
        .maybeSingle();
      previousStoragePath = existingRow?.image_url ?? null;
    }

    // 1. Insertion ou mise à jour (upsert si un UUID stable est fourni côté hors ligne)
    let savedRecipeId = input.id;

    if (!savedRecipeId) {
      const { data: created, error: createError } = await this.client
        .from('recipes')
        .insert({
          user_id: input.userId,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          preparation_time: input.preparationTimeMinutes,
          cooking_time: input.cookingTimeMinutes,
          servings: input.servings,
          difficulty: input.difficulty,
          instructions: normalizedSteps,
          is_draft: input.isDraft,
        })
        .select('id')
        .single();

      if (createError || !created) {
        throw buildRepositoryError("Impossible d'enregistrer la recette.", createError);
      }
      savedRecipeId = created.id;
    } else {
      const { error: upsertError } = await this.client.from('recipes').upsert(
        {
          id: savedRecipeId,
          user_id: input.userId,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          preparation_time: input.preparationTimeMinutes,
          cooking_time: input.cookingTimeMinutes,
          servings: input.servings,
          difficulty: input.difficulty,
          instructions: normalizedSteps,
          is_draft: input.isDraft,
          deleted_at: null,
        },
        { onConflict: 'id' },
      );

      if (upsertError) {
        throw buildRepositoryError('Impossible de mettre à jour la recette.', upsertError);
      }
    }

    // 2. Gestion de la photo privée dans Storage si modifiée ou retirée
    const imageChange = input.imageChange ?? { kind: 'keep' };
    if (imageChange.kind === 'upload') {
      const newStoragePath = await this.uploadRecipePhoto(
        input.userId,
        savedRecipeId,
        imageChange.localUri,
      );
      const { error: imgUpdateErr } = await this.client
        .from('recipes')
        .update({ image_url: newStoragePath })
        .eq('id', savedRecipeId)
        .eq('user_id', input.userId);

      if (imgUpdateErr) {
        await this.removeStoragePathIfOwned(input.userId, newStoragePath);
        throw new Error("Impossible d'associer la photo à la recette.");
      }

      if (previousStoragePath && previousStoragePath !== newStoragePath) {
        await this.removeStoragePathIfOwned(input.userId, previousStoragePath);
      }
    } else if (imageChange.kind === 'remove' && previousStoragePath) {
      await this.client
        .from('recipes')
        .update({ image_url: null })
        .eq('id', savedRecipeId)
        .eq('user_id', input.userId);
      await this.removeStoragePathIfOwned(input.userId, previousStoragePath);
    }

    // 3. Synchronisation des lignes `recipe_ingredients`
    const { error: deleteIngErr } = await this.client
      .from('recipe_ingredients')
      .delete()
      .eq('recipe_id', savedRecipeId);

    if (deleteIngErr) {
      throw new Error('Impossible de mettre à jour la liste des ingrédients de la recette.');
    }

    if (dedupedIngredients.length > 0) {
      const rowsToInsert = dedupedIngredients.map((item) => ({
        recipe_id: savedRecipeId,
        ingredient_id: item.ingredientId,
        quantity: item.quantity,
        unit: item.unit,
        is_optional: item.isOptional,
      }));

      const { error: insertIngErr } = await this.client
        .from('recipe_ingredients')
        .insert(rowsToInsert);

      if (insertIngErr) {
        throw new Error("Impossible d'enregistrer les ingrédients de la recette.");
      }
    }

    const reloaded = await this.getById(input.userId, savedRecipeId);
    if (!reloaded) {
      throw new Error('La recette a été enregistrée mais sa relecture a échoué.');
    }

    return reloaded;
  }

  async delete(userId: string, recipeId: string): Promise<void> {
    const { data: existing } = await this.client
      .from('recipes')
      .select('image_url')
      .eq('id', recipeId)
      .eq('user_id', userId)
      .maybeSingle();

    const { error } = await this.client
      .from('recipes')
      .delete()
      .eq('id', recipeId)
      .eq('user_id', userId);

    if (error) {
      throw buildRepositoryError('Impossible de supprimer cette recette.', error);
    }

    if (existing?.image_url) {
      await this.removeStoragePathIfOwned(userId, existing.image_url);
    }
  }
}
