import { isLikelyNetworkError } from '@/domain/services/sync-engine';

/**
 * Conserve la détection des erreurs réseau renvoyées par `supabase-js`
 * afin que les dépôts hybrides puissent basculer proprement sur SQLite hors ligne.
 */
export function buildRepositoryError(
  fallbackMessage: string,
  error: { message?: string | undefined } | null | undefined,
): Error {
  const rawMessage = error?.message;
  if (rawMessage && isLikelyNetworkError(new Error(rawMessage))) {
    return new Error(`Network request failed: ${rawMessage}`);
  }
  return new Error(fallbackMessage);
}
