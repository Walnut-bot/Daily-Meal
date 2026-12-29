export interface KeyValueDriver {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const DEFAULT_CHUNK_SIZE = 1800;
const CHUNK_COUNT_SUFFIX = '__chunk_count';
const chunkKey = (baseKey: string, index: number): string => `${baseKey}__chunk_${index}`;

/**
 * Adaptateur de stockage clé-valeur segmentant automatiquement les valeurs > 1800 caractères
 * afin de respecter la limite stricte de 2048 octets d'Expo SecureStore (Keychain / Keystore)
 * pour les sessions JWT Supabase Auth volumineuses.
 */
export function createChunkedStorage(
  driver: KeyValueDriver,
  chunkSize = DEFAULT_CHUNK_SIZE,
): KeyValueDriver {
  async function clearChunks(key: string): Promise<void> {
    const countRaw = await driver.getItem(`${key}${CHUNK_COUNT_SUFFIX}`);
    if (!countRaw) return;

    const count = Number.parseInt(countRaw, 10);
    if (Number.isFinite(count) && count > 0) {
      await Promise.all(
        Array.from({ length: count }, (_, idx) => driver.removeItem(chunkKey(key, idx))),
      );
    }
    await driver.removeItem(`${key}${CHUNK_COUNT_SUFFIX}`);
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const countRaw = await driver.getItem(`${key}${CHUNK_COUNT_SUFFIX}`);
      if (!countRaw) {
        return driver.getItem(key);
      }

      const count = Number.parseInt(countRaw, 10);
      if (!Number.isFinite(count) || count <= 0) {
        return null;
      }

      const parts = await Promise.all(
        Array.from({ length: count }, (_, idx) => driver.getItem(chunkKey(key, idx))),
      );

      if (parts.some((part) => part === null)) {
        return null;
      }

      return parts.join('');
    },

    async setItem(key: string, value: string): Promise<void> {
      await clearChunks(key);

      if (value.length <= chunkSize) {
        await driver.setItem(key, value);
        return;
      }

      await driver.removeItem(key);
      const chunks: string[] = [];
      for (let offset = 0; offset < value.length; offset += chunkSize) {
        chunks.push(value.slice(offset, offset + chunkSize));
      }

      await Promise.all(chunks.map((part, idx) => driver.setItem(chunkKey(key, idx), part)));
      await driver.setItem(`${key}${CHUNK_COUNT_SUFFIX}`, String(chunks.length));
    },

    async removeItem(key: string): Promise<void> {
      await clearChunks(key);
      await driver.removeItem(key);
    },
  };
}
