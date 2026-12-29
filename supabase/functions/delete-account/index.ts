import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resolveSecretKey(): string {
  const secretKeysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (secretKeysJson) {
    try {
      const parsed = JSON.parse(secretKeysJson) as Record<string, string>;
      if (parsed.default) {
        return parsed.default;
      }
    } catch {
      // Repli sur SUPABASE_SERVICE_ROLE_KEY si le JSON n'est pas exploitable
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

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing or invalid Authorization header' }, 401);
  }

  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    return jsonResponse({ error: 'Empty bearer token' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!supabaseUrl) {
    return jsonResponse({ error: 'Server configuration error' }, 500);
  }

  let secretKey: string;
  try {
    secretKey = resolveSecretKey();
  } catch {
    return jsonResponse({ error: 'Server configuration error' }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // Vérification serveur stricte du jeton JWT auprès de Supabase Auth
  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const userId = userData.user.id;

  // Nettoyage paginé des images privées de l'utilisateur dans Storage
  // (évite un blocage FK `storage.objects` lors de `auth.admin.deleteUser`, même au-delà de 100 fichiers).
  const BATCH_SIZE = 100;
  for (let page = 0; page < 50; page += 1) {
    const { data: files, error: listError } = await supabaseAdmin.storage
      .from('recipe-images')
      .list(userId, { limit: BATCH_SIZE, offset: 0 });

    if (listError || !files || files.length === 0) {
      break;
    }

    const paths = files.map((file) => `${userId}/${file.name}`);
    const { error: removeError } = await supabaseAdmin.storage.from('recipe-images').remove(paths);
    if (removeError || files.length < BATCH_SIZE) {
      break;
    }
  }

  // Suppression définitive de l'utilisateur Auth -> cascade SQL vers profiles et les 9 tables
  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId, false);
  if (deleteError) {
    return jsonResponse({ error: 'Account deletion failed' }, 500);
  }

  return jsonResponse({ deleted: true }, 200);
});
