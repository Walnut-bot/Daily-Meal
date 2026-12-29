import type { Ingredient, IngredientAlias } from '../entities/ingredient';
import type {
  DetectedIngredientCandidate,
  PreparedScanImage,
  ScanQuotaInfo,
  StockScanAnalysisResult,
} from '../entities/stock-scan';

export interface StockScanCatalogSnapshot {
  ingredients: Ingredient[];
  aliases: IngredientAlias[];
}

export interface StockScanPort {
  analyzePhotos(
    images: readonly PreparedScanImage[],
    consentAccepted: boolean,
  ): Promise<StockScanAnalysisResult>;
  loadMatchCatalog(userId: string): Promise<StockScanCatalogSnapshot>;
}

export type { DetectedIngredientCandidate, ScanQuotaInfo };
