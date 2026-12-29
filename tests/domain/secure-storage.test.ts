import { describe, expect, it } from 'vitest';

import { createChunkedStorage, type KeyValueDriver } from '@/lib/supabase/secure-storage';

function createInMemoryDriver(): { driver: KeyValueDriver; store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    driver: {
      getItem: async (key) => store.get(key) ?? null,
      setItem: async (key, value) => {
        store.set(key, value);
      },
      removeItem: async (key) => {
        store.delete(key);
      },
    },
  };
}

describe('createChunkedStorage (SecureStore >2048B safeguard)', () => {
  it('stores values below chunkSize in a single direct key', async () => {
    const { driver, store } = createInMemoryDriver();
    const storage = createChunkedStorage(driver, 100);

    await storage.setItem('sb-session', 'short-token');
    expect(store.get('sb-session')).toBe('short-token');
    expect(store.has('sb-session__chunk_count')).toBe(false);
    expect(await storage.getItem('sb-session')).toBe('short-token');
  });

  it('splits large JWT session payloads across chunks and reassembles them accurately', async () => {
    const { driver, store } = createInMemoryDriver();
    const storage = createChunkedStorage(driver, 1000);

    const largeSessionPayload = JSON.stringify({
      access_token: 'a'.repeat(1800),
      refresh_token: 'r'.repeat(1400),
      user: { id: '11111111-1111-1111-1111-111111111111', email: 'camille@example.fr' },
    });

    await storage.setItem('sb-session', largeSessionPayload);
    expect(store.has('sb-session')).toBe(false);
    expect(store.get('sb-session__chunk_count')).toBe('4');
    expect(await storage.getItem('sb-session')).toBe(largeSessionPayload);

    // Remplacement par une petite valeur -> purge les anciens segments
    await storage.setItem('sb-session', 'compact');
    expect(store.has('sb-session__chunk_count')).toBe(false);
    expect(store.has('sb-session__chunk_0')).toBe(false);
    expect(await storage.getItem('sb-session')).toBe('compact');

    // Suppression complète
    await storage.removeItem('sb-session');
    expect(await storage.getItem('sb-session')).toBeNull();
  });
});
