import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, BannerNotice, Button, Card, ScreenContainer, SectionHeader } from '@/components/ui';
import type { SyncEntityType } from '@/domain/entities/sync';
import { useAuth } from '@/features/auth/auth-context';
import {
  resolveOutboxConflict,
  retryFailedSyncEntries,
  syncWithRemote,
} from '@/lib/offline/sync-service';
import { useSyncStore } from '@/store/sync-store';
import type { ThemePreference } from '@/store/ui-store';
import { useAppTheme } from '@/theme/use-app-theme';

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  description: string;
  icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline';
}[] = [
  {
    value: 'system',
    label: 'Automatique (Système)',
    description: "Suit le réglage d'apparence de votre téléphone",
    icon: 'phone-portrait-outline',
  },
  {
    value: 'light',
    label: 'Mode clair',
    description: 'Fond lumineux optimal en cuisine éclairée',
    icon: 'sunny-outline',
  },
  {
    value: 'dark',
    label: 'Mode sombre',
    description: 'Confort visuel en basse luminosité',
    icon: 'moon-outline',
  },
];

const ENTITY_LABELS: Record<SyncEntityType, string> = {
  recipe: 'Recette',
  ingredient: 'Ingrédient',
  pantry_item: 'Stock',
  meal_plan: 'Planning',
  meal_plan_entry: 'Repas planifié',
  shopping_list_item: 'Article de courses',
};

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Jamais synchronisé';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function SettingsScreen() {
  const router = useRouter();
  const { theme, themePreference, changeThemePreference } = useAppTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const isOffline = useSyncStore((s) => s.isOffline);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedEntries = useSyncStore((s) => s.failedEntries);
  const conflictEntries = useSyncStore((s) => s.conflictEntries);
  const lastError = useSyncStore((s) => s.lastError);

  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const handleManualSync = async () => {
    if (!user) return;
    setActionError(null);
    setActionMessage(null);
    const summary = await syncWithRemote(user.id);
    if (!summary) {
      setActionError('Synchronisation impossible pour le moment.');
      return;
    }
    await queryClient.invalidateQueries();
    if (summary.stoppedOffline) {
      setActionError('Réseau indisponible : vos modifications restent en attente localement.');
    } else if (summary.conflictCount > 0) {
      setActionMessage(
        `${summary.syncedCount} envoyé(s), ${summary.conflictCount} conflit(s) à arbitrer ci-dessous.`,
      );
    } else {
      setActionMessage(
        `Synchronisation terminée (${summary.syncedCount} modification(s) envoyée(s)).`,
      );
    }
  };

  const handleRetryFailed = async () => {
    if (!user) return;
    setActionError(null);
    await retryFailedSyncEntries(user.id);
    await queryClient.invalidateQueries();
  };

  const handleResolveConflict = async (
    entryId: string,
    resolution: 'keep_local' | 'keep_remote',
  ) => {
    if (!user) return;
    setResolvingId(entryId);
    setActionError(null);
    setActionMessage(null);
    try {
      await resolveOutboxConflict(user.id, entryId, resolution);
      await queryClient.invalidateQueries();
      setActionMessage(
        resolution === 'keep_local'
          ? 'Votre version locale a été appliquée sur le serveur.'
          : 'La version serveur a été conservée.',
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossible de résoudre ce conflit.');
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <ScreenContainer>
      {/* Apparence : Mode clair / sombre / système */}
      <View className="mb-6">
        <SectionHeader
          title="Apparence"
          subtitle="Choisissez entre le thème clair, sombre ou automatique"
        />
        <Card className="gap-2">
          {THEME_OPTIONS.map((option) => {
            const isSelected = themePreference === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked: isSelected }}
                onPress={() => changeThemePreference(option.value)}
                className={`flex-row items-center rounded-xl border p-3.5 ${
                  isSelected
                    ? 'border-brand bg-brand-light/70 dark:border-green-500 dark:bg-green-950/70'
                    : 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50'
                }`}
              >
                <Ionicons
                  name={option.icon}
                  size={20}
                  color={isSelected ? theme.primary : theme.textSecondary}
                />
                <View className="ml-3 flex-1">
                  <Text className="text-sm font-bold text-ink dark:text-white">{option.label}</Text>
                  <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">
                    {option.description}
                  </Text>
                </View>
                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={isSelected ? theme.primary : theme.textSecondary}
                />
              </Pressable>
            );
          })}
        </Card>
      </View>

      {/* Mode hors ligne & synchronisation */}
      <View className="mb-6">
        <SectionHeader
          title="Mode hors ligne & synchronisation"
          subtitle="Cache local SQLite et file d'attente sécurisée"
        />
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-semibold text-ink dark:text-white">État du réseau</Text>
            <Badge
              label={isOffline ? 'Hors ligne' : 'En ligne'}
              tone={isOffline ? 'almost' : 'ready'}
            />
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-xs text-ink-muted dark:text-gray-400">
              Dernière synchronisation
            </Text>
            <Text className="text-xs font-medium text-ink dark:text-gray-200">
              {formatSyncTimestamp(lastSyncedAt)}
            </Text>
          </View>

          <View className="flex-row flex-wrap gap-2">
            <Badge
              label={`En attente (${pendingCount})`}
              tone={pendingCount > 0 ? 'almost' : 'neutral'}
            />
            <Badge
              label={`Échecs (${failedEntries.length})`}
              tone={failedEntries.length > 0 ? 'missing' : 'neutral'}
            />
            <Badge
              label={`Conflits (${conflictEntries.length})`}
              tone={conflictEntries.length > 0 ? 'missing' : 'neutral'}
            />
          </View>

          {lastError ? (
            <Text className="text-xs text-accent-dark dark:text-orange-300">{lastError}</Text>
          ) : null}

          {actionMessage ? (
            <BannerNotice
              icon="checkmark-circle-outline"
              title="Synchronisation"
              message={actionMessage}
            />
          ) : null}

          {actionError ? (
            <BannerNotice
              tone="warning"
              icon="alert-circle-outline"
              title="Attention"
              message={actionError}
            />
          ) : null}

          <View className="flex-row flex-wrap gap-2 pt-1">
            <View className="flex-1">
              <Button
                label="Synchroniser maintenant"
                icon="sync-outline"
                variant="primary"
                fullWidth
                isLoading={isSyncing}
                onPress={() => void handleManualSync()}
              />
            </View>
            {failedEntries.length > 0 ? (
              <Button
                label="Réessayer les échecs"
                variant="outline"
                onPress={() => void handleRetryFailed()}
              />
            ) : null}
          </View>

          {/* Résolution explicite des conflits (jamais d'écrasement silencieux) */}
          {conflictEntries.length > 0 ? (
            <View className="mt-2 gap-2.5 border-t border-gray-100 pt-3 dark:border-gray-700">
              <Text className="text-sm font-bold text-ink dark:text-white">
                Conflits à résoudre ({conflictEntries.length})
              </Text>
              {conflictEntries.map((entry) => (
                <View
                  key={entry.id}
                  className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 dark:border-orange-700 dark:bg-orange-950/40"
                >
                  <Text className="text-xs font-bold text-ink dark:text-white">
                    {ENTITY_LABELS[entry.entityType]} ({entry.operation})
                  </Text>
                  <Text className="mt-1 text-xs text-ink-muted dark:text-gray-300">
                    {entry.errorMessage ??
                      'Une modification concurrente a été détectée sur le serveur.'}
                  </Text>
                  <View className="mt-2.5 flex-row gap-2">
                    <View className="flex-1">
                      <Button
                        label="Garder ma version"
                        size="sm"
                        variant="accent"
                        fullWidth
                        isLoading={resolvingId === entry.id}
                        onPress={() => void handleResolveConflict(entry.id, 'keep_local')}
                      />
                    </View>
                    <View className="flex-1">
                      <Button
                        label="Version serveur"
                        size="sm"
                        variant="outline"
                        fullWidth
                        isLoading={resolvingId === entry.id}
                        onPress={() => void handleResolveConflict(entry.id, 'keep_remote')}
                      />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      </View>

      {/* Confidentialité IA */}
      <View className="mb-6">
        <SectionHeader
          title="Analyse photo & confidentialité"
          subtitle="Respect de vos données personnelles"
        />
        <Card className="gap-3">
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Lors de l&apos;utilisation de « Scanner mon stock », aucune image n&apos;est envoyée
            sans votre consentement explicite, aucune photo n&apos;est conservée sur le serveur et
            chaque ingrédient détecté requiert votre confirmation avant d&apos;entrer dans votre
            stock.
          </Text>
          <Button
            label="Lire la politique de confidentialité"
            icon="shield-checkmark-outline"
            variant="secondary"
            size="sm"
            onPress={() => router.push('/privacy')}
          />
        </Card>
      </View>

      {/* À propos */}
      <View>
        <SectionHeader title="À propos" />
        <Card className="flex-row items-center justify-between">
          <Text className="text-sm font-medium text-ink dark:text-gray-200">Daily-Meal</Text>
          <Text className="text-xs font-semibold text-ink-muted dark:text-gray-400">
            v{appVersion}
          </Text>
        </Card>
      </View>
    </ScreenContainer>
  );
}
