import type { Ingredient, IngredientCategory } from './ingredient';
import type { MeasurementUnit } from './unit';

export const SCAN_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export type ScanConfidence = (typeof SCAN_CONFIDENCE_LEVELS)[number];

export const SCAN_CONFIDENCE_LABELS: Record<ScanConfidence, string> = {
  high: 'Fiabilité élevée',
  medium: 'À vérifier',
  low: 'Incertain',
};

export const MAX_SCAN_PHOTOS = 3;
export const MAX_SCAN_IMAGE_BYTES = 2 * 1024 * 1024; // 2 Mo par photo préparée
export const MAX_SCAN_TOTAL_BYTES = 4 * 1024 * 1024; // 4 Mo cumulés

export type AllowedScanMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface PreparedScanImage {
  localId: string;
  uri: string;
  width: number;
  height: number;
  mimeType: AllowedScanMimeType;
  base64: string;
  estimatedBytes: number;
}

export interface DetectedIngredientCandidate {
  name: string;
  quantity: number | null;
  unit: MeasurementUnit | null;
  confidence: ScanConfidence;
}

export interface ScanQuotaInfo {
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
}

export interface StockScanAnalysisResult {
  isUsable: boolean;
  ingredients: DetectedIngredientCandidate[];
  warnings: string[];
  quota?: ScanQuotaInfo | undefined;
}

export type ScanMatchSource = 'catalog_exact' | 'personal_exact' | 'alias_exact' | 'unmatched';

export type ScanMergeStrategy = 'combine' | 'replace';

export interface ReviewableScanItem {
  localId: string;
  detectedName: string;
  normalizedName: string;
  confidence: ScanConfidence;
  /** Vrai si la détection est moyenne/faible ou sans correspondance exacte dans le référentiel */
  isUncertain: boolean;
  matchedIngredient: Ingredient | null;
  matchSource: ScanMatchSource;
  /** Seuls les éléments `selected === true` sont enregistrés dans le stock */
  selected: boolean;
  quantityState: 'known' | 'unknown';
  quantityText: string;
  unit: MeasurementUnit | null;
  /** Utilisé uniquement si l'utilisateur valide la création d'un ingrédient personnel */
  newIngredientCategory: IngredientCategory;
  newIngredientDefaultUnit: MeasurementUnit | null;
  mergeStrategy: ScanMergeStrategy;
}

export type StockScanErrorCode =
  | 'UNAUTHORIZED'
  | 'AI_NOT_CONFIGURED'
  | 'AI_QUOTA_EXHAUSTED'
  | 'AI_AUTH_ERROR'
  | 'CONSENT_REQUIRED'
  | 'INVALID_IMAGE'
  | 'TOO_MANY_IMAGES'
  | 'IMAGE_TOO_LARGE'
  | 'RATE_LIMIT_EXCEEDED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_RATE_LIMIT'
  | 'UPSTREAM_ERROR'
  | 'MALFORMED_AI_RESPONSE'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR';
