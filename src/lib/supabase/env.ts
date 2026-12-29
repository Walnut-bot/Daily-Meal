export interface SupabasePublicEnv {
  url: string;
  publishableKey: string;
}

/**
 * Lit et valide les variables publiques Supabase (clé publishable moderne `sb_publishable_...`,
 * avec repli sur `EXPO_PUBLIC_SUPABASE_ANON_KEY` pour compatibilité ascendante).
 */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey =
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !publishableKey) {
    throw new Error(
      'Configuration Supabase manquante : définissez EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY dans un fichier .env à la racine (voir .env.example).',
    );
  }

  return { url, publishableKey };
}

export function hasSupabasePublicEnv(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() &&
    (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim()),
  );
}
