import { afterEach, describe, expect, it } from 'vitest';

import { getSupabasePublicEnv, hasSupabasePublicEnv } from '@/lib/supabase/env';

describe('Supabase public environment validation', () => {
  const originalUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalPubKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const originalAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = originalUrl;

    if (originalPubKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPubKey;

    if (originalAnonKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
  });

  it('reads modern EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY when present', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    expect(hasSupabasePublicEnv()).toBe(true);
    expect(getSupabasePublicEnv()).toEqual({
      url: 'https://example.supabase.co',
      publishableKey: 'sb_publishable_test',
    });
  });

  it('falls back to legacy EXPO_PUBLIC_SUPABASE_ANON_KEY if publishable key is omitted', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'legacy_anon_test';

    expect(hasSupabasePublicEnv()).toBe(true);
    expect(getSupabasePublicEnv().publishableKey).toBe('legacy_anon_test');
  });

  it('throws a clear configuration error when variables are missing', () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    expect(hasSupabasePublicEnv()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/Configuration Supabase manquante/);
  });
});
