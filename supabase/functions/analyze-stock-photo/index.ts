import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_UNITS = new Set([
  'mg',
  'g',
  'kg',
  'ml',
  'cl',
  'dl',
  'L',
  'piece',
  'cac',
  'cas',
  'pincee',
]);
const ALLOWED_CONFIDENCES = new Set(['high', 'medium', 'low']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const MAX_PHOTOS_PER_REQUEST = 3;
const MAX_SINGLE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 Mo par photo compressée
const MAX_TOTAL_IMAGE_BYTES = 4 * 1024 * 1024; // 4 Mo cumulés par analyse
const MAX_SCANS_PER_HOUR = 10;
const MAX_SCANS_PER_DAY = 20;
const MAX_PHOTOS_PER_DAY = 40;
const MAX_DETECTED_ITEMS = 60;
const OPENAI_TIMEOUT_MS = 30_000;
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

type AiProvider = 'gemini' | 'openai';

interface InputImage {
  base64: string;
  mimeType: string;
}

interface DetectedIngredient {
  name: string;
  quantity: number | null;
  unit: string | null;
  confidence: 'high' | 'medium' | 'low';
}

interface ValidatedAiOutput {
  isUsable: boolean;
  ingredients: DetectedIngredient[];
  warnings: string[];
}

function resolveSecretKey(): string {
  const secretKeysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (secretKeysJson) {
    try {
      const parsed = JSON.parse(secretKeysJson) as Record<string, string>;
      if (parsed.default) {
        return parsed.default;
      }
    } catch {
      // Repli sur la clé legacy SUPABASE_SERVICE_ROLE_KEY si le JSON n'est pas exploitable
    }
  }

  const legacyServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacyServiceRoleKey) {
    return legacyServiceRoleKey;
  }

  throw new Error('Missing server secret key configuration.');
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function estimateBase64Bytes(base64: string): number {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned) return 0;
  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

function isValidBase64Payload(value: string): boolean {
  const cleaned = value.replace(/\s+/g, '');
  if (cleaned.length < 16) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(cleaned);
}

function normalizeSimpleName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function validateAndSanitizeAiOutput(raw: unknown): ValidatedAiOutput | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  if (typeof obj.isUsable !== 'boolean' || !Array.isArray(obj.ingredients)) {
    return null;
  }

  const warnings: string[] = [];
  if (Array.isArray(obj.warnings)) {
    for (const warning of obj.warnings.slice(0, 8)) {
      if (typeof warning === 'string' && warning.trim().length > 0) {
        warnings.push(warning.trim().slice(0, 240));
      }
    }
  }

  const seen = new Map<string, DetectedIngredient>();
  const confidenceRank: Record<'high' | 'medium' | 'low', number> = {
    high: 3,
    medium: 2,
    low: 1,
  };

  for (const item of obj.ingredients.slice(0, MAX_DETECTED_ITEMS)) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return null;
    }

    const entry = item as Record<string, unknown>;
    if (typeof entry.name !== 'string') {
      return null;
    }
    const cleanName = entry.name.trim().slice(0, 100);
    if (!cleanName) {
      continue;
    }

    const confidence =
      typeof entry.confidence === 'string' && ALLOWED_CONFIDENCES.has(entry.confidence)
        ? (entry.confidence as 'high' | 'medium' | 'low')
        : null;
    if (!confidence) {
      return null;
    }

    let quantity: number | null = null;
    let unit: string | null = null;

    if (entry.quantity !== null && entry.quantity !== undefined) {
      if (
        typeof entry.quantity !== 'number' ||
        !Number.isFinite(entry.quantity) ||
        entry.quantity <= 0
      ) {
        quantity = null;
      } else {
        quantity = Math.round(entry.quantity * 1000) / 1000;
      }
    }

    if (entry.unit !== null && entry.unit !== undefined) {
      if (typeof entry.unit === 'string' && ALLOWED_UNITS.has(entry.unit)) {
        unit = entry.unit;
      } else {
        unit = null;
      }
    }

    // Ne jamais conserver une quantité orpheline sans unité valide ni une unité sans quantité
    if (quantity === null || unit === null) {
      quantity = null;
      unit = null;
    }

    const key = normalizeSimpleName(cleanName);
    if (!key) continue;

    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, { name: cleanName, quantity, unit, confidence });
      continue;
    }

    const bestConfidence =
      confidenceRank[confidence] >= confidenceRank[existing.confidence]
        ? confidence
        : existing.confidence;

    // En cas de doublon sur plusieurs photos : ne pas inventer de somme incertaine
    let mergedQty = existing.quantity;
    let mergedUnit = existing.unit;
    if (existing.quantity === null && quantity !== null && unit !== null) {
      mergedQty = quantity;
      mergedUnit = unit;
    } else if (
      existing.quantity !== null &&
      quantity !== null &&
      (existing.unit !== unit || existing.quantity !== quantity)
    ) {
      mergedQty = null;
      mergedUnit = null;
    }

    seen.set(key, {
      name: existing.name,
      quantity: mergedQty,
      unit: mergedUnit,
      confidence: bestConfidence,
    });
  }

  return {
    isUsable: obj.isUsable,
    ingredients: Array.from(seen.values()),
    warnings,
  };
}

const SYSTEM_PROMPT = `Tu es un assistant strict d'inventaire alimentaire pour l'application mobile Daily-Meal.
Analyse la ou les photos fournies (réfrigérateur, congélateur, placard/armoire, conserves, provisions ou réserve au sol).

RÈGLES IMPÉRATIVES :
1. N'invente JAMAIS un ingrédient qui n'est pas clairement visible ou dont l'emballage n'est pas identifiable.
2. Si un aliment ou un emballage est ambigu ou partiellement caché, marque confidence = "low" ou "medium" selon la certitude réelle (n'utilise "high" que lorsqu'il est immédiatement reconnaissable).
3. N'invente JAMAIS une quantité. Retourne quantity: null et unit: null dans tous les cas où le poids/volume n'est pas clairement lisible sur l'emballage ou où les unités ne sont pas nettement dénombrables à l'œil nu.
4. Si une quantité est fiable, utilise EXCLUSIVEMENT l'une des unités normalisées : mg, g, kg, ml, cl, dl, L, piece, cac, cas, pincee.
5. Ne déduis et ne mentionne JAMAIS la fraîcheur, la comestibilité ou une date de péremption estimée à partir de l'aspect visuel.
6. Utilise des noms d'ingrédients courts, génériques, en français et au singulier (ex. "tomate", "oeuf", "lait", "corned-beef", "mais doux", "petits pois", "pilon de poulet", "riz", "huile d'olive").
7. Si la photo est floue, trop sombre, illisible ou ne contient aucun aliment, retourne isUsable: false, ingredients: [] et une explication concise en français dans warnings.
8. Ajoute dans warnings un bref avertissement si certaines zones de la photo sont masquées ou illisibles.`;

const RESPONSE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isUsable', 'ingredients', 'warnings'],
  properties: {
    isUsable: {
      type: 'boolean',
      description: 'true si la photo permet d identifier au moins potentiellement des aliments.',
    },
    ingredients: {
      type: 'array',
      description: 'Liste des ingrédients alimentaires potentiellement visibles.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'quantity', 'unit', 'confidence'],
        properties: {
          name: {
            type: 'string',
            description: 'Nom générique court en français au singulier.',
          },
          quantity: {
            type: ['number', 'null'],
            description: 'Quantité uniquement si lisible ou clairement dénombrable, sinon null.',
          },
          unit: {
            type: ['string', 'null'],
            enum: ['mg', 'g', 'kg', 'ml', 'cl', 'dl', 'L', 'piece', 'cac', 'cas', 'pincee', null],
            description: 'Unité normalisée associée à quantity, sinon null.',
          },
          confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low'],
            description: 'Niveau de certitude visuelle.',
          },
        },
      },
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Avertissements éventuels sur la qualité de la photo ou des zones illisibles.',
    },
  },
};

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['isUsable', 'ingredients', 'warnings'],
  properties: {
    isUsable: {
      type: 'BOOLEAN',
      description: 'true si la photo permet d identifier au moins potentiellement des aliments.',
    },
    ingredients: {
      type: 'ARRAY',
      description: 'Liste des ingrédients alimentaires potentiellement visibles.',
      items: {
        type: 'OBJECT',
        required: ['name', 'quantity', 'unit', 'confidence'],
        properties: {
          name: {
            type: 'STRING',
            description: 'Nom générique court en français au singulier.',
          },
          quantity: {
            type: 'NUMBER',
            nullable: true,
            description: 'Quantité uniquement si lisible ou clairement dénombrable, sinon null.',
          },
          unit: {
            type: 'STRING',
            nullable: true,
            enum: ['mg', 'g', 'kg', 'ml', 'cl', 'dl', 'L', 'piece', 'cac', 'cas', 'pincee'],
            description: 'Unité normalisée associée à quantity, sinon null.',
          },
          confidence: {
            type: 'STRING',
            enum: ['high', 'medium', 'low'],
            description: 'Niveau de certitude visuelle.',
          },
        },
      },
    },
    warnings: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Avertissements éventuels sur la qualité de la photo ou des zones illisibles.',
    },
  },
};

function resolveAiProviderConfig(): { provider: AiProvider; apiKey: string; model: string } | null {
  const forcedProvider = Deno.env.get('AI_PROVIDER')?.trim().toLowerCase();
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  const openAiKey = Deno.env.get('OPENAI_API_KEY')?.trim();

  if (forcedProvider === 'gemini' && geminiKey) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: Deno.env.get('GEMINI_VISION_MODEL')?.trim() || DEFAULT_GEMINI_MODEL,
    };
  }

  if (forcedProvider === 'openai' && openAiKey) {
    return {
      provider: 'openai',
      apiKey: openAiKey,
      model: Deno.env.get('OPENAI_VISION_MODEL')?.trim() || DEFAULT_OPENAI_MODEL,
    };
  }

  // Priorité automatique à Gemini si configuré (offre gratuite sans carte via Google AI Studio)
  if (geminiKey) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: Deno.env.get('GEMINI_VISION_MODEL')?.trim() || DEFAULT_GEMINI_MODEL,
    };
  }

  if (openAiKey) {
    return {
      provider: 'openai',
      apiKey: openAiKey,
      model: Deno.env.get('OPENAI_VISION_MODEL')?.trim() || DEFAULT_OPENAI_MODEL,
    };
  }

  return null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  // 1. Authentification stricte par JWT utilisateur
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
  }

  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    return jsonResponse({ error: 'Jeton d’authentification vide.', code: 'UNAUTHORIZED' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!supabaseUrl) {
    return jsonResponse({ error: 'Configuration serveur incomplète.', code: 'SERVER_ERROR' }, 500);
  }

  let secretKey: string;
  try {
    secretKey = resolveSecretKey();
  } catch {
    return jsonResponse({ error: 'Configuration serveur incomplète.', code: 'SERVER_ERROR' }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Session invalide ou expirée.', code: 'UNAUTHORIZED' }, 401);
  }
  const userId = userData.user.id;

  // 2. Sélection automatique du fournisseur IA côté serveur (Gemini gratuit prioritaire, sinon OpenAI)
  const providerConfig = resolveAiProviderConfig();
  if (!providerConfig) {
    return jsonResponse(
      {
        error:
          "Le service d'analyse photo IA n'est pas encore configuré sur le serveur (GEMINI_API_KEY ou OPENAI_API_KEY manquant).",
        code: 'AI_NOT_CONFIGURED',
      },
      503,
    );
  }
  const { provider, apiKey, model } = providerConfig;

  // 3. Validation stricte du payload (consentement explicite, nombre et taille des images)
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Requête JSON invalide.', code: 'INVALID_PAYLOAD' }, 400);
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return jsonResponse({ error: 'Format de requête invalide.', code: 'INVALID_PAYLOAD' }, 400);
  }

  const payload = body as Record<string, unknown>;
  if (payload.consentAccepted !== true) {
    return jsonResponse(
      {
        error: "Votre accord explicite est requis avant d'envoyer une photo pour analyse.",
        code: 'CONSENT_REQUIRED',
      },
      400,
    );
  }

  if (!Array.isArray(payload.images) || payload.images.length === 0) {
    return jsonResponse(
      { error: 'Ajoutez au moins une photo à analyser.', code: 'INVALID_IMAGE' },
      400,
    );
  }

  if (payload.images.length > MAX_PHOTOS_PER_REQUEST) {
    return jsonResponse(
      {
        error: `Maximum ${MAX_PHOTOS_PER_REQUEST} photos par analyse.`,
        code: 'TOO_MANY_IMAGES',
      },
      400,
    );
  }

  const validatedImages: InputImage[] = [];
  let totalBytes = 0;

  for (const rawImg of payload.images) {
    if (typeof rawImg !== 'object' || rawImg === null || Array.isArray(rawImg)) {
      return jsonResponse({ error: 'Format image invalide.', code: 'INVALID_IMAGE' }, 400);
    }
    const imgObj = rawImg as Record<string, unknown>;
    const mimeType = typeof imgObj.mimeType === 'string' ? imgObj.mimeType.trim() : '';
    const base64 = typeof imgObj.base64 === 'string' ? imgObj.base64.replace(/\s+/g, '') : '';

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonResponse(
        { error: 'Format image non pris en charge (JPEG, PNG ou WebP).', code: 'INVALID_IMAGE' },
        400,
      );
    }

    if (!isValidBase64Payload(base64)) {
      return jsonResponse({ error: 'Données image illisibles.', code: 'INVALID_IMAGE' }, 400);
    }

    const bytes = estimateBase64Bytes(base64);
    if (bytes > MAX_SINGLE_IMAGE_BYTES) {
      return jsonResponse(
        {
          error: 'Une photo dépasse la taille maximale autorisée (2 Mo).',
          code: 'IMAGE_TOO_LARGE',
        },
        413,
      );
    }
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_IMAGE_BYTES) {
      return jsonResponse(
        {
          error: 'Les photos dépassent la limite cumulée autorisée (4 Mo).',
          code: 'IMAGE_TOO_LARGE',
        },
        413,
      );
    }

    validatedImages.push({ base64, mimeType });
  }

  // 4. Limitation de débit par utilisateur (protection contre les coûts excessifs)
  const nowMs = Date.now();
  const oneDayAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const oneHourAgoMs = nowMs - 60 * 60 * 1000;

  const { data: recentRows, error: quotaReadErr } = await supabaseAdmin
    .from('ai_scan_usage')
    .select('created_at, photo_count')
    .eq('user_id', userId)
    .gte('created_at', oneDayAgoIso);

  if (quotaReadErr) {
    return jsonResponse(
      { error: 'Impossible de vérifier le quota d’analyse pour le moment.', code: 'SERVER_ERROR' },
      500,
    );
  }

  const dailyRows = recentRows ?? [];
  const usedDayScans = dailyRows.length;
  const usedDayPhotos = dailyRows.reduce(
    (sum, row) => sum + (typeof row.photo_count === 'number' ? row.photo_count : 1),
    0,
  );
  const usedHourScans = dailyRows.filter(
    (row) => new Date(row.created_at).getTime() >= oneHourAgoMs,
  ).length;

  if (
    usedHourScans >= MAX_SCANS_PER_HOUR ||
    usedDayScans >= MAX_SCANS_PER_DAY ||
    usedDayPhotos + validatedImages.length > MAX_PHOTOS_PER_DAY
  ) {
    return jsonResponse(
      {
        error:
          "Limite temporaire d'analyses photo atteinte pour maîtriser les coûts. Vous pouvez continuer à ajouter vos ingrédients manuellement.",
        code: 'RATE_LIMIT_EXCEEDED',
        quota: {
          usedToday: usedDayScans,
          dailyLimit: MAX_SCANS_PER_DAY,
          remainingToday: Math.max(0, MAX_SCANS_PER_DAY - usedDayScans),
        },
      },
      429,
    );
  }

  // Réservation immédiate du quota (supprimée si OpenAI renvoie une panne serveur 5xx)
  const { data: usageRecord, error: usageInsertErr } = await supabaseAdmin
    .from('ai_scan_usage')
    .insert({
      user_id: userId,
      photo_count: validatedImages.length,
      model,
      detected_count: 0,
    })
    .select('id')
    .single();

  if (usageInsertErr || !usageRecord) {
    return jsonResponse(
      { error: 'Impossible d’enregistrer la demande d’analyse.', code: 'SERVER_ERROR' },
      500,
    );
  }

  const releaseReservation = async () => {
    await supabaseAdmin.from('ai_scan_usage').delete().eq('id', usageRecord.id);
  };

  // 5. Appel au fournisseur IA configuré (Gemini natif gratuit ou OpenAI Vision)
  const userPromptText = `Identifie uniquement les ingrédients alimentaires visibles sur ${
    validatedImages.length > 1 ? `ces ${validatedImages.length} photos` : 'cette photo'
  }. Regroupe les doublons. N'invente aucune quantité et n'estime jamais la fraîcheur.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);

  let aiResponse: Response;
  try {
    if (provider === 'gemini') {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      aiResponse = await fetch(geminiUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                { text: userPromptText },
                ...validatedImages.map((img) => ({
                  inlineData: {
                    mimeType: img.mimeType,
                    data: img.base64,
                  },
                })),
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 2048,
            responseMimeType: 'application/json',
            responseSchema: GEMINI_RESPONSE_SCHEMA,
          },
        }),
      });
    } else {
      const userContent: Array<Record<string, unknown>> = [
        { type: 'text', text: userPromptText },
        ...validatedImages.map((img) => ({
          type: 'image_url',
          image_url: {
            url: `data:${img.mimeType};base64,${img.base64}`,
            detail: 'auto',
          },
        })),
      ];

      aiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 1500,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userContent },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'stock_scan_ingredients',
              strict: true,
              schema: RESPONSE_JSON_SCHEMA,
            },
          },
        }),
      });
    }
  } catch (err) {
    clearTimeout(timeoutId);
    await releaseReservation();
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isAbort
          ? "L'analyse photo a pris trop de temps. Réessayez avec une photo plus légère."
          : "Impossible de joindre le service d'analyse photo IA.",
        code: isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
      },
      504,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!aiResponse.ok) {
    if (aiResponse.status >= 500 || aiResponse.status === 429) {
      await releaseReservation();
    }

    let upstreamCode = '';
    let upstreamType = '';
    let upstreamStatus = '';
    let upstreamMessage = '';
    try {
      const errBody = (await aiResponse.json()) as {
        error?: { code?: unknown; type?: unknown; status?: unknown; message?: unknown };
      };
      upstreamCode = typeof errBody?.error?.code === 'string' ? errBody.error.code : '';
      upstreamType = typeof errBody?.error?.type === 'string' ? errBody.error.type : '';
      upstreamStatus = typeof errBody?.error?.status === 'string' ? errBody.error.status : '';
      upstreamMessage =
        typeof errBody?.error?.message === 'string' ? errBody.error.message.toLowerCase() : '';
    } catch {
      // Corps d'erreur non-JSON
    }

    const isQuotaExhausted =
      upstreamCode === 'insufficient_quota' ||
      upstreamType === 'insufficient_quota' ||
      upstreamCode === 'billing_hard_limit_reached';

    if (isQuotaExhausted) {
      return jsonResponse(
        {
          error:
            "Le compte API IA n'a plus de crédits disponibles. Configurez une clé gratuite Gemini (GEMINI_API_KEY) ou rechargez votre compte.",
          code: 'AI_QUOTA_EXHAUSTED',
        },
        402,
      );
    }

    const isInvalidKey =
      aiResponse.status === 401 ||
      aiResponse.status === 403 ||
      upstreamCode === 'invalid_api_key' ||
      upstreamMessage.includes('api key not valid') ||
      upstreamMessage.includes('api_key_invalid');

    if (isInvalidKey) {
      return jsonResponse(
        {
          error: 'La clé API IA configurée sur Supabase est invalide ou expirée.',
          code: 'AI_AUTH_ERROR',
        },
        502,
      );
    }

    if (
      aiResponse.status === 404 ||
      upstreamCode === 'model_not_found' ||
      upstreamStatus === 'NOT_FOUND'
    ) {
      return jsonResponse(
        {
          error: `Le modèle IA configuré (${model}) est indisponible ou non autorisé.`,
          code: 'UPSTREAM_ERROR',
        },
        502,
      );
    }

    return jsonResponse(
      {
        error:
          aiResponse.status === 429
            ? "Le service d'analyse est temporairement saturé. Réessayez dans quelques instants."
            : "L'analyse de la photo a échoué côté fournisseur IA.",
        code: aiResponse.status === 429 ? 'UPSTREAM_RATE_LIMIT' : 'UPSTREAM_ERROR',
      },
      aiResponse.status === 429 ? 429 : 502,
    );
  }

  // 6. Parsing et validation stricte côté serveur de la réponse IA
  let rawJsonResponse: Record<string, unknown>;
  try {
    rawJsonResponse = (await aiResponse.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Réponse invalide reçue du service d'analyse IA.", code: 'MALFORMED_AI_RESPONSE' },
      502,
    );
  }

  let rawContent: string | null = null;
  let wasRefused = false;

  if (provider === 'gemini') {
    const candidates = rawJsonResponse.candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      wasRefused = true;
    } else {
      const firstCandidate = candidates[0] as Record<string, unknown>;
      const finishReason =
        typeof firstCandidate.finishReason === 'string' ? firstCandidate.finishReason : '';
      if (
        finishReason === 'SAFETY' ||
        finishReason === 'RECITATION' ||
        finishReason === 'PROHIBITED_CONTENT'
      ) {
        wasRefused = true;
      } else {
        const content = firstCandidate.content as
          { parts?: Array<{ text?: unknown; thought?: unknown }> } | undefined;
        const textPart = content?.parts?.find(
          (p) => p.thought !== true && typeof p.text === 'string' && p.text.trim().length > 0,
        );
        rawContent = typeof textPart?.text === 'string' ? textPart.text : null;
      }
    }
  } else {
    const choices = rawJsonResponse.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      return jsonResponse(
        { error: "Réponse vide reçue du service d'analyse IA.", code: 'MALFORMED_AI_RESPONSE' },
        502,
      );
    }

    const firstChoice = choices[0] as Record<string, unknown>;
    const message = firstChoice.message as Record<string, unknown> | undefined;
    if (typeof message?.refusal === 'string' && message.refusal.trim().length > 0) {
      wasRefused = true;
    } else {
      rawContent = typeof message?.content === 'string' ? message.content : null;
    }
  }

  if (wasRefused) {
    return jsonResponse(
      {
        isUsable: false,
        ingredients: [],
        warnings: ["L'image n'a pas pu être analysée. Utilisez une photo claire de vos aliments."],
        quota: {
          usedToday: usedDayScans + 1,
          dailyLimit: MAX_SCANS_PER_DAY,
          remainingToday: Math.max(0, MAX_SCANS_PER_DAY - (usedDayScans + 1)),
        },
      },
      200,
    );
  }

  if (!rawContent) {
    return jsonResponse(
      { error: "Contenu vide retourné par l'analyse IA.", code: 'MALFORMED_AI_RESPONSE' },
      502,
    );
  }

  let parsedContent: unknown;
  try {
    const cleanedJson = rawContent
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '');
    parsedContent = JSON.parse(cleanedJson);
  } catch {
    return jsonResponse(
      { error: "Réponse structurée malformée reçue de l'IA.", code: 'MALFORMED_AI_RESPONSE' },
      502,
    );
  }

  const validated = validateAndSanitizeAiOutput(parsedContent);
  if (!validated) {
    return jsonResponse(
      {
        error: "La structure de réponse de l'IA n'a pas passé la validation serveur.",
        code: 'MALFORMED_AI_RESPONSE',
      },
      502,
    );
  }

  await supabaseAdmin
    .from('ai_scan_usage')
    .update({ detected_count: validated.ingredients.length })
    .eq('id', usageRecord.id);

  // Aucune image conservée : réponse renvoyée immédiatement à l'application mobile
  return jsonResponse(
    {
      isUsable: validated.isUsable,
      ingredients: validated.ingredients,
      warnings: validated.warnings,
      quota: {
        usedToday: usedDayScans + 1,
        dailyLimit: MAX_SCANS_PER_DAY,
        remainingToday: Math.max(0, MAX_SCANS_PER_DAY - (usedDayScans + 1)),
      },
    },
    200,
  );
});
