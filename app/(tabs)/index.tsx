import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  EmptyState,
  LoadingState,
  ScreenContainer,
  SectionHeader,
} from '@/components/ui';
import { UNIT_LABELS } from '@/domain/entities/unit';
import { evaluateExpiration, filterPantryItems } from '@/domain/services/pantry-service';
import { formatLocalIsoDate } from '@/domain/services/week-dates';
import { useAuth } from '@/features/auth/auth-context';
import { useUserPantryQuery } from '@/features/pantry/use-pantry';
import { useWeekMealEntriesQuery } from '@/features/planning/use-planning';
import { useUserRecipesQuery } from '@/features/recipes/use-recipes';
import { RecommendationCard } from '@/features/recommendations/components/RecommendationCard';
import { useRecommendations } from '@/features/recommendations/use-recommendations';
import { hasSupabasePublicEnv } from '@/lib/supabase/env';
import { useSyncStore } from '@/store/sync-store';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isSupabaseConfigured = hasSupabasePublicEnv();
  const isOffline = useSyncStore((state) => state.isOffline);
  const pendingCount = useSyncStore((state) => state.pendingCount);
  const conflictCount = useSyncStore((state) => state.conflictEntries.length);
  const { data: pantryItems = [] } = useUserPantryQuery();
  const {
    recommendations,
    countsByCategory,
    publishedRecipeCount,
    isLoading: isRecoLoading,
  } = useRecommendations();

  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);
  const { data: todayEntries = [] } = useWeekMealEntriesQuery(todayIso, todayIso);
  const { data: allRecipes = [] } = useUserRecipesQuery();

  const recipeTitleById = useMemo(
    () => new Map(allRecipes.map((r) => [r.id, r.title])),
    [allRecipes],
  );
  const todayLunchEntries = useMemo(
    () => todayEntries.filter((entry) => entry.mealType === 'lunch'),
    [todayEntries],
  );
  const todayDinnerEntries = useMemo(
    () => todayEntries.filter((entry) => entry.mealType === 'dinner'),
    [todayEntries],
  );

  const expiringSoonItems = useMemo(
    () => filterPantryItems(pantryItems, { statusFilter: 'expiring' }, todayIso).slice(0, 4),
    [pantryItems, todayIso],
  );

  const topRecommendations = useMemo(() => recommendations.slice(0, 3), [recommendations]);

  const greetingName = user?.displayName ? `, ${user.displayName}` : '';

  return (
    <ScreenContainer>
      {/* En-tête de bienvenue Daily-Meal & actions principales */}
      <View className="mb-6 rounded-2xl bg-brand-light p-5 dark:bg-green-950/90">
        <Text className="text-xs font-bold uppercase tracking-wider text-brand-dark dark:text-green-300">
          Daily-Meal · Bonjour{greetingName}
        </Text>
        <Text className="mt-1 text-2xl font-bold text-ink dark:text-white">
          Que cuisine-t-on aujourd&apos;hui ?
        </Text>
        <Text className="mt-1.5 text-sm leading-5 text-ink-muted dark:text-gray-300">
          Comparez vos ingrédients disponibles (frigo, congélateur, placards et réserve) avec vos
          recettes personnelles.
        </Text>

        <View className="mt-4 flex-row flex-wrap gap-3">
          <Button
            label="Scanner mon stock"
            icon="camera-outline"
            variant="accent"
            onPress={() => router.push('/scan-stock')}
            accessibilityHint="Ouvre l'analyse photo de vos provisions avec validation manuelle"
          />
          <Button
            label="Filtrer mes idées"
            icon="options-outline"
            variant="outline"
            onPress={() => router.push('/recommendations')}
          />
        </View>
      </View>

      {isOffline || pendingCount > 0 || conflictCount > 0 ? (
        <View className="mb-6">
          <Pressable accessibilityRole="button" onPress={() => router.push('/settings')}>
            <BannerNotice
              tone={conflictCount > 0 ? 'warning' : 'info'}
              icon={isOffline ? 'cloud-offline-outline' : 'sync-outline'}
              title={
                conflictCount > 0
                  ? `${conflictCount} conflit(s) de synchronisation à résoudre`
                  : isOffline
                    ? 'Mode hors ligne actif'
                    : `${pendingCount} modification(s) en attente d'envoi`
              }
              message={
                conflictCount > 0
                  ? 'Touchez ici pour choisir entre votre version locale et la version serveur (aucun écrasement silencieux).'
                  : 'Vos recettes, votre stock et votre planning restent consultables. Touchez pour ouvrir la synchronisation.'
              }
            />
          </Pressable>
        </View>
      ) : null}

      {!isSupabaseConfigured ? (
        <View className="mb-6">
          <BannerNotice
            tone="warning"
            icon="warning-outline"
            title="Configuration Supabase requise"
            message="Renseignez EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY dans votre fichier .env local."
          />
        </View>
      ) : null}

      {/* Section 1 : Recettes recommandées en direct depuis le moteur déterministe */}
      <View className="mb-6">
        <SectionHeader
          title="Recettes recommandées"
          subtitle="Issues exclusivement de votre catalogue personnel"
          actionLabel={publishedRecipeCount > 0 ? 'Tout voir & filtrer' : 'Voir mes recettes'}
          onActionPress={() =>
            router.push(publishedRecipeCount > 0 ? '/recommendations' : '/(tabs)/recipes')
          }
        />

        <View className="mb-3 flex-row flex-wrap gap-2">
          <Badge label={`Prêt à cuisiner (${countsByCategory.ready})`} tone="ready" />
          <Badge label={`Presque prêt (${countsByCategory.almost_ready})`} tone="almost" />
          <Badge label={`À compléter (${countsByCategory.needs_shopping})`} tone="missing" />
        </View>

        {isRecoLoading ? (
          <LoadingState message="Comparaison de vos recettes avec votre stock..." />
        ) : topRecommendations.length > 0 ? (
          <View className="gap-3">
            {topRecommendations.map((rec) => (
              <RecommendationCard
                key={rec.recipeId}
                recommendation={rec}
                onPress={() => router.push(`/recipes/${rec.recipeId}`)}
              />
            ))}
            {recommendations.length > 3 ? (
              <Button
                label={`Voir les ${recommendations.length} recettes analysées`}
                icon="arrow-forward-outline"
                variant="secondary"
                fullWidth
                onPress={() => router.push('/recommendations')}
              />
            ) : null}
          </View>
        ) : (
          <EmptyState
            icon="restaurant-outline"
            title="Aucune recommandation disponible"
            description="Enregistrez et publiez vos premières recettes, puis ajoutez les ingrédients présents dans votre stock pour découvrir ce que vous pouvez préparer."
            actionLabel="Ajouter une recette"
            actionIcon="add-outline"
            onActionPress={() => router.push('/recipes/new')}
          />
        )}
      </View>

      {/* Section 2 : Ingrédients à utiliser prochainement */}
      <View className="mb-6">
        <SectionHeader
          title="À utiliser prochainement"
          subtitle="Ingrédients proches de leur date de péremption"
          actionLabel="Gérer mon stock"
          onActionPress={() => router.push('/(tabs)/pantry')}
        />
        {expiringSoonItems.length > 0 ? (
          <View className="gap-2.5">
            {expiringSoonItems.map((item) => {
              const exp = evaluateExpiration(item.expirationDate, todayIso);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Voir ${item.ingredientName} dans mon stock`}
                  onPress={() => router.push('/(tabs)/pantry')}
                >
                  <Card className="flex-row items-center justify-between">
                    <View className="flex-1 pr-3">
                      <Text className="text-sm font-bold text-ink dark:text-white">
                        {item.ingredientName}
                      </Text>
                      <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                        {item.quantity.state === 'known'
                          ? `${item.quantity.value} ${UNIT_LABELS[item.quantity.unit]}`
                          : 'Quantité inconnue'}
                      </Text>
                    </View>
                    {exp.label ? (
                      <Badge
                        label={exp.label}
                        tone={exp.urgency === 'expired' ? 'missing' : 'almost'}
                      />
                    ) : null}
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <EmptyState
            icon="time-outline"
            title="Aucune alerte de péremption"
            description="Les produits de votre stock dont la date limite approche s'afficheront en priorité ici."
            actionLabel="Ouvrir mon stock"
            actionIcon="cube-outline"
            onActionPress={() => router.push('/(tabs)/pantry')}
          />
        )}
      </View>

      {/* Section 3 : Repas du jour */}
      <View className="mb-2">
        <SectionHeader
          title="Repas du jour"
          subtitle="Votre menu planifié pour aujourd'hui"
          actionLabel="Voir le planning"
          onActionPress={() => router.push('/(tabs)/planning')}
        />
        <View className="gap-3">
          <Card className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-xs font-semibold uppercase text-brand dark:text-green-400">
                Déjeuner
              </Text>
              {todayLunchEntries.length > 0 ? (
                <View className="mt-1 gap-1">
                  {todayLunchEntries.map((entry) => (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/recipes/${entry.recipeId}`)}
                    >
                      <Text className="text-sm font-bold text-ink dark:text-white">
                        {recipeTitleById.get(entry.recipeId) ?? 'Recette planifiée'} ·{' '}
                        <Text className="font-normal text-ink-muted dark:text-gray-400">
                          {entry.servings} port.
                        </Text>
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
                  Aucun repas planifié pour ce midi
                </Text>
              )}
            </View>
            <Button
              label={todayLunchEntries.length > 0 ? 'Modifier' : 'Planifier'}
              size="sm"
              variant="secondary"
              onPress={() => router.push('/(tabs)/planning')}
            />
          </Card>

          <Card className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-xs font-semibold uppercase text-accent dark:text-orange-400">
                Dîner
              </Text>
              {todayDinnerEntries.length > 0 ? (
                <View className="mt-1 gap-1">
                  {todayDinnerEntries.map((entry) => (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/recipes/${entry.recipeId}`)}
                    >
                      <Text className="text-sm font-bold text-ink dark:text-white">
                        {recipeTitleById.get(entry.recipeId) ?? 'Recette planifiée'} ·{' '}
                        <Text className="font-normal text-ink-muted dark:text-gray-400">
                          {entry.servings} port.
                        </Text>
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
                  Aucun repas planifié pour ce soir
                </Text>
              )}
            </View>
            <Button
              label={todayDinnerEntries.length > 0 ? 'Modifier' : 'Planifier'}
              size="sm"
              variant="secondary"
              onPress={() => router.push('/(tabs)/planning')}
            />
          </Card>
        </View>
      </View>
    </ScreenContainer>
  );
}
