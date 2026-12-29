/**
 * Mots invariables courants en cuisine française se terminant par 's' ou 'x' au singulier,
 * qu'il ne faut pas tronquer lors de la normalisation au singulier.
 */
const INVARIABLE_SINGULARS = new Set([
  'ananas',
  'anchois',
  'antillais',
  'artichaut',
  'brebis',
  'cassis',
  'cerfeuil',
  'coulis',
  'couscous',
  'dos',
  'frais',
  'gros',
  'houmous',
  'jus',
  'mais',
  'noix',
  'pain_epices',
  'paris',
  'pois',
  'radis',
  'ras',
  'riz',
  'sauce',
  'tapioca',
]);

function singularizeToken(token: string): string {
  if (token.length <= 2) return token;
  if (INVARIABLE_SINGULARS.has(token)) return token;
  if (token.endsWith('z')) return token; // ex: riz
  if (token.endsWith('eaux')) return `${token.slice(0, -1)}`; // poireaux -> poireau
  if (token.endsWith('aux') && token.length > 4) return `${token.slice(0, -3)}al`;
  if (token.endsWith('oux') && token === 'choux') return 'chou';
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Normalise un nom d'ingrédient pour l'unicité (`normalized_name`) et le rapprochement IA :
 * - minuscules
 * - remplacement des ligatures (`œ` -> `oe`, `æ` -> `ae`)
 * - suppression des accents (NFD)
 * - normalisation de la ponctuation et des espaces multiples
 * - mise au singulier simple mot par mot (ex. "Œufs frais" -> "oeuf frais", "Tomates cerises" -> "tomate cerise")
 */
export function normalizeIngredientName(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’\-_/]+/g, ' ')
    .replace(/[^a-z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word) => singularizeToken(word))
    .join(' ');
}
