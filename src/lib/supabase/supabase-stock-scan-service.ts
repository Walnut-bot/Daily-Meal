import type { SupabaseClient } from '@supabase/supabase-js';

import type { IngredientAlias } from '@/domain/entities/ingredient';
import {
  MAX_SCAN_TOTAL_BYTES,
  type PreparedScanImage,
  type StockScanAnalysisResult,
} from '@/domain/entities/stock-scan';
import type { StockScanCatalogSnapshot, StockScanPort } from '@/domain/ports/stock-scan-port';
import { mapStockScanErrorToFrench } from '@/domain/services/stock-scan-service';
import {
  stockScanRequestSchema,
  stockScanResponseSchema,
} from '@/lib/validation/stock-scan.schema';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';
import { getSupabasePublicEnv } from './env';
import { mapIngredientRow } from './mappers';

const SCAN_FETCH_TIMEOUT_MS = 38_000;

export class StockScanApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'StockScanApiError';
    this.code = code;
    this.status = status;
  }
}

export class SupabaseStockScanService implements StockScanPort {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  async analyzePhotos(
    images: readonly PreparedScanImage[],
    consentAccepted: boolean,
  ): Promise<StockScanAnalysisResult> {
    const requestCheck = stockScanRequestSchema.safeParse({
      consentAccepted,
      images: images.map((img) => ({
        mimeType: img.mimeType,
        base64: img.base64,
        estimatedBytes: img.estimatedBytes,
      })),
    });

    if (!requestCheck.success) {
      throw new StockScanApiError(
        consentAccepted ? 'INVALID_IMAGE' : 'CONSENT_REQUIRED',
        mapStockScanErrorToFrench(consentAccepted ? 'INVALID_IMAGE' : 'CONSENT_REQUIRED'),
        400,
      );
    }

    const totalBytes = images.reduce((sum, img) => sum + img.estimatedBytes, 0);
    if (totalBytes > MAX_SCAN_TOTAL_BYTES) {
      throw new StockScanApiError(
        'IMAGE_TOO_LARGE',
        mapStockScanErrorToFrench('IMAGE_TOO_LARGE'),
        413,
      );
    }

    const {
      data: { session },
    } = await this.client.auth.getSession();

    if (!session?.access_token) {
      throw new StockScanApiError('UNAUTHORIZED', mapStockScanErrorToFrench('UNAUTHORIZED'), 401);
    }

    const { url, publishableKey } = getSupabasePublicEnv();
    const endpoint = `${url}/functions/v1/analyze-stock-photo`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SCAN_FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          apikey: publishableKey,
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          consentAccepted: true,
          images: images.map((img) => ({
            mimeType: img.mimeType,
            base64: img.base64,
          })),
        }),
      });
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const code = isTimeout ? 'UPSTREAM_TIMEOUT' : 'NETWORK_ERROR';
      throw new StockScanApiError(code, mapStockScanErrorToFrench(code), isTimeout ? 504 : 0);
    } finally {
      clearTimeout(timeoutId);
    }

    let rawBody: unknown;
    try {
      rawBody = await response.json();
    } catch {
      throw new StockScanApiError(
        'MALFORMED_AI_RESPONSE',
        mapStockScanErrorToFrench('MALFORMED_AI_RESPONSE'),
        response.status,
      );
    }

    if (!response.ok) {
      const errorObj =
        typeof rawBody === 'object' && rawBody !== null ? (rawBody as Record<string, unknown>) : {};
      const code = typeof errorObj.code === 'string' ? errorObj.code : 'SERVER_ERROR';
      const serverMsg = typeof errorObj.error === 'string' ? errorObj.error : undefined;

      throw new StockScanApiError(
        code,
        mapStockScanErrorToFrench(code, serverMsg),
        response.status,
      );
    }

    const parsed = stockScanResponseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new StockScanApiError(
        'MALFORMED_AI_RESPONSE',
        mapStockScanErrorToFrench('MALFORMED_AI_RESPONSE'),
        502,
      );
    }

    return {
      isUsable: parsed.data.isUsable,
      ingredients: parsed.data.ingredients,
      warnings: parsed.data.warnings,
      quota: parsed.data.quota,
    };
  }

  async loadMatchCatalog(_userId: string): Promise<StockScanCatalogSnapshot> {
    const [ingredientsRes, aliasesRes] = await Promise.all([
      this.client.from('ingredients').select('*').order('name', { ascending: true }).range(0, 999),
      this.client.from('ingredient_aliases').select('*').range(0, 999),
    ]);

    if (ingredientsRes.error) {
      throw new Error(
        'Impossible de charger le référentiel des ingrédients pour le rapprochement.',
      );
    }

    const aliases: IngredientAlias[] = (aliasesRes.data ?? []).map((row) => ({
      id: row.id,
      ingredientId: row.ingredient_id,
      userId: row.user_id,
      aliasName: row.alias_name,
      normalizedAlias: row.normalized_alias,
    }));

    return {
      ingredients: (ingredientsRes.data ?? []).map(mapIngredientRow),
      aliases,
    };
  }
}
