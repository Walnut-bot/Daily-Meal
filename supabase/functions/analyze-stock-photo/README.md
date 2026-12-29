# Edge Function `analyze-stock-photo` (Phase 8 — Daily-Meal)

Analyse 1 à 3 photos de provisions (frigo, congélateur, placard ou réserve) via **Google Gemini API** (gratuit sans carte bancaire via Google AI Studio — **recommandé**) ou **OpenAI Vision**, avec validation stricte du JSON structuré et sans jamais conserver les photos.

## Déploiement sur le projet Supabase `ybodxbjkaoscxhtjtmqp`

1. Appliquer la migration de quotas :
   - [`supabase/migrations/20261228195000_ai_scan_rate_limits.sql`](../../migrations/20261228195000_ai_scan_rate_limits.sql)
2. Configurer le secret serveur IA (ne **jamais** préfixer par `EXPO_PUBLIC_`) :
   - **Option A — Gratuit sans carte (recommandé) : Google Gemini**
     1. Créer une clé gratuite sur https://aistudio.google.com/apikey
     2. L'enregistrer dans Supabase :
        ```bash
        supabase secrets set GEMINI_API_KEY="AIza..." --project-ref ybodxbjkaoscxhtjtmqp
        # Optionnel : modèle par défaut = gemini-3.5-flash-lite
        supabase secrets set GEMINI_VISION_MODEL="gemini-3.5-flash-lite" --project-ref ybodxbjkaoscxhtjtmqp
        ```
   - **Option B — OpenAI (nécessite des crédits API)**
     ```bash
     supabase secrets set OPENAI_API_KEY="sk-..." --project-ref ybodxbjkaoscxhtjtmqp
     supabase secrets set OPENAI_VISION_MODEL="gpt-4o-mini" --project-ref ybodxbjkaoscxhtjtmqp
     ```
   _(Si `GEMINI_API_KEY` est présent, il est utilisé automatiquement en priorité. Forçable via `AI_PROVIDER=gemini` ou `AI_PROVIDER=openai`.)_
3. Déployer la fonction (avec `verify_jwt = false` car elle vérifie elle-même le JWT utilisateur via `supabaseAdmin.auth.getUser`, compatible clés `sb_publishable_...`) :
   ```bash
   npx supabase functions deploy analyze-stock-photo --no-verify-jwt --project-ref ybodxbjkaoscxhtjtmqp
   ```

## Note de confidentialité

- Sur le **Free Tier Google AI Studio**, Google indique que les contenus soumis peuvent être utilisés pour améliorer ses produits. Évitez donc de photographier des visages ou des documents personnels.
- Daily-Meal ne conserve aucune photo dans Supabase Storage ni dans ses journaux.
