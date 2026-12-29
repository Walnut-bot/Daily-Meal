/**
 * Extrait les paramètres d'authentification présents dans la query string (`?...`)
 * ou le fragment (`#...`) d'une URL de redirection Supabase Auth (deep link mobile).
 */
export function extractAuthParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  const segments: string[] = [];
  if (queryIndex !== -1) {
    const end = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : url.length;
    segments.push(url.slice(queryIndex + 1, end));
  }
  if (hashIndex !== -1) {
    segments.push(url.slice(hashIndex + 1));
  }

  for (const segment of segments) {
    const searchParams = new URLSearchParams(segment);
    searchParams.forEach((val, key) => {
      params[key] = val;
    });
  }

  return params;
}
