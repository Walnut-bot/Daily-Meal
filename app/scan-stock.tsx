import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  SectionHeader,
} from '@/components/ui';
import type { Ingredient } from '@/domain/entities/ingredient';
import {
  MAX_SCAN_PHOTOS,
  MAX_SCAN_TOTAL_BYTES,
  type PreparedScanImage,
  type ReviewableScanItem,
  type ScanQuotaInfo,
} from '@/domain/entities/stock-scan';
import {
  buildConfirmedScanSavePlan,
  matchDetectedIngredientsToCatalog,
} from '@/domain/services/stock-scan-service';
import { useAuth } from '@/features/auth/auth-context';
import { usePantryRepository, useUserPantryQuery } from '@/features/pantry/use-pantry';
import { IngredientAutocompleteModal } from '@/features/recipes/components/IngredientAutocompleteModal';
import { useRecipeRepositories } from '@/features/recipes/use-recipes';
import { DetectedIngredientRow } from '@/features/stock-scan/components/DetectedIngredientRow';
import {
  pickMultipleImagesFromLibrary,
  prepareImageForAiScan,
  takeScanPhotoWithCamera,
} from '@/lib/images/image-preparation';
import { SupabaseStockScanService } from '@/lib/supabase/supabase-stock-scan-service';
import { useSyncStore } from '@/store/sync-store';
import { useAppTheme } from '@/theme/use-app-theme';

type ScanStage = 'select' | 'analyzing' | 'review';

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export default function ScanStockScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { theme } = useAppTheme();
  const { user } = useAuth();
  const isOffline = useSyncStore((state) => state.isOffline);

  const { data: pantryItems = [] } = useUserPantryQuery();
  const pantryRepo = usePantryRepository();
  const { ingredientRepo } = useRecipeRepositories();
  const scanService = useMemo(() => new SupabaseStockScanService(), []);

  const [stage, setStage] = useState<ScanStage>('select');
  const [photos, setPhotos] = useState<PreparedScanImage[]>([]);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [isPreparingPhoto, setIsPreparingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [photoIsUsable, setPhotoIsUsable] = useState(true);
  const [quota, setQuota] = useState<ScanQuotaInfo | null>(null);

  const [reviewItems, setReviewItems] = useState<ReviewableScanItem[]>([]);
  const [replacingLocalId, setReplacingLocalId] = useState<string | null>(null);
  const [isManualAddModalOpen, setIsManualAddModalOpen] = useState(false);

  const pantryByIngredientId = useMemo(() => {
    const map = new Map(pantryItems.map((item) => [item.ingredientId, item]));
    return map;
  }, [pantryItems]);

  const totalBytes = useMemo(
    () => photos.reduce((sum, img) => sum + img.estimatedBytes, 0),
    [photos],
  );
  const remainingSlots = Math.max(0, MAX_SCAN_PHOTOS - photos.length);
  const selectedCount = useMemo(
    () => reviewItems.filter((item) => item.selected).length,
    [reviewItems],
  );
  const uncertainCount = useMemo(
    () => reviewItems.filter((item) => item.isUncertain).length,
    [reviewItems],
  );

  const appendPreparedUris = async (uris: readonly string[]) => {
    if (uris.length === 0) return;
    setErrorMessage(null);
    setIsPreparingPhoto(true);
    try {
      const preparedBatch: PreparedScanImage[] = [];
      let runningTotal = totalBytes;

      for (const uri of uris.slice(0, remainingSlots)) {
        const prepared = await prepareImageForAiScan(uri);
        if (runningTotal + prepared.estimatedBytes > MAX_SCAN_TOTAL_BYTES) {
          setErrorMessage(
            'La taille cumulée des photos dépasse 4 Mo. Retirez une photo avant d’en ajouter une autre.',
          );
          break;
        }
        runningTotal += prepared.estimatedBytes;
        preparedBatch.push(prepared);
      }

      if (preparedBatch.length > 0) {
        setPhotos((prev) => [...prev, ...preparedBatch].slice(0, MAX_SCAN_PHOTOS));
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erreur lors de la préparation de la photo.',
      );
    } finally {
      setIsPreparingPhoto(false);
    }
  };

  const handleTakePhoto = async () => {
    if (remainingSlots <= 0) return;
    setErrorMessage(null);
    try {
      const uri = await takeScanPhotoWithCamera();
      if (uri) {
        await appendPreparedUris([uri]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossible d’ouvrir la caméra.');
    }
  };

  const handlePickMultiple = async () => {
    if (remainingSlots <= 0) return;
    setErrorMessage(null);
    try {
      const uris = await pickMultipleImagesFromLibrary(remainingSlots);
      await appendPreparedUris(uris);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossible d’ouvrir la galerie.');
    }
  };

  const handleRemovePhoto = (localId: string) => {
    setPhotos((prev) => prev.filter((p) => p.localId !== localId));
  };

  const handleAnalyze = async () => {
    if (!user) {
      setErrorMessage('Votre session a expiré. Veuillez vous reconnecter.');
      return;
    }
    if (photos.length === 0) {
      setErrorMessage('Ajoutez au moins une photo avant de lancer l’analyse.');
      return;
    }
    if (!consentAccepted) {
      setErrorMessage(
        "Cochez la case de consentement avant d'envoyer vos photos vers le service d'analyse externe.",
      );
      return;
    }

    setErrorMessage(null);
    setWarnings([]);
    setStage('analyzing');

    try {
      const [analysis, catalog] = await Promise.all([
        scanService.analyzePhotos(photos, true),
        scanService.loadMatchCatalog(user.id),
      ]);

      setPhotoIsUsable(analysis.isUsable);
      setWarnings(analysis.warnings);
      if (analysis.quota) {
        setQuota(analysis.quota);
      }

      const matched = matchDetectedIngredientsToCatalog(
        analysis.ingredients,
        catalog.ingredients,
        catalog.aliases,
        pantryItems,
      );

      setReviewItems(matched);
      setStage('review');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Impossible d'analyser les photos pour le moment. Réessayez ou ajoutez manuellement.",
      );
      setStage('select');
    }
  };

  const handleUpdateReviewItem = (updated: ReviewableScanItem) => {
    setReviewItems((prev) =>
      prev.map((item) => (item.localId === updated.localId ? updated : item)),
    );
  };

  const handleRemoveReviewItem = (localId: string) => {
    setReviewItems((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleReplaceMatch = (ingredient: Ingredient) => {
    if (!replacingLocalId) return;
    const existing = pantryByIngredientId.get(ingredient.id);

    setReviewItems((prev) =>
      prev.map((item) => {
        if (item.localId !== replacingLocalId) return item;
        return {
          ...item,
          matchedIngredient: ingredient,
          matchSource: ingredient.userId !== null ? 'personal_exact' : 'catalog_exact',
          isUncertain: item.confidence !== 'high',
          selected: true,
          unit: item.unit ?? ingredient.defaultUnit,
          mergeStrategy: existing?.quantity.state === 'known' ? 'combine' : 'replace',
        };
      }),
    );
    setReplacingLocalId(null);
  };

  const handleAddManualItemToReview = (ingredient: Ingredient) => {
    const alreadyPresent = reviewItems.some((item) => item.matchedIngredient?.id === ingredient.id);
    if (alreadyPresent) return;

    const existing = pantryByIngredientId.get(ingredient.id);
    setReviewItems((prev) => [
      ...prev,
      {
        localId: `manual-${ingredient.id}-${Date.now()}`,
        detectedName: ingredient.name,
        normalizedName: ingredient.normalizedName,
        confidence: 'high',
        isUncertain: false,
        matchedIngredient: ingredient,
        matchSource: ingredient.userId !== null ? 'personal_exact' : 'catalog_exact',
        selected: true,
        quantityState: 'unknown',
        quantityText: '',
        unit: ingredient.defaultUnit,
        newIngredientCategory: ingredient.category,
        newIngredientDefaultUnit: ingredient.defaultUnit,
        mergeStrategy: existing?.quantity.state === 'known' ? 'combine' : 'replace',
      },
    ]);
  };

  const handleConfirmAndSave = async () => {
    if (!user) {
      setErrorMessage('Votre session a expiré. Veuillez vous reconnecter.');
      return;
    }

    setErrorMessage(null);
    const planResult = buildConfirmedScanSavePlan(reviewItems, pantryItems);
    if (!planResult.ok) {
      setErrorMessage(planResult.message);
      return;
    }

    setIsSaving(true);
    try {
      for (const entry of planResult.items) {
        let targetIngredientId: string;

        if (entry.existingIngredient) {
          targetIngredientId = entry.existingIngredient.id;
        } else if (entry.newIngredientInput) {
          const createdIngredient = await ingredientRepo.createPersonalIngredient({
            userId: user.id,
            name: entry.newIngredientInput.name,
            category: entry.newIngredientInput.category,
            defaultUnit: entry.newIngredientInput.defaultUnit,
          });
          targetIngredientId = createdIngredient.id;
        } else {
          continue;
        }

        const existingPantry = pantryByIngredientId.get(targetIngredientId);

        // Conserver la date de péremption existante si déjà renseignée ; ne jamais l'inventer depuis une photo
        await pantryRepo.save({
          userId: user.id,
          ingredientId: targetIngredientId,
          quantity: entry.quantity,
          expirationDate: existingPantry?.expirationDate ?? null,
        });
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pantry', user.id] }),
        queryClient.invalidateQueries({ queryKey: ['ingredients'] }),
      ]);

      // Étape 10 : bascule immédiate vers le moteur de recommandation déterministe
      router.replace('/recommendations');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue lors de l'enregistrement des ingrédients confirmés.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ScreenContainer withKeyboardAvoiding>
      {isOffline ? (
        <View className="mb-4">
          <BannerNotice
            tone="warning"
            icon="cloud-offline-outline"
            title="Connexion internet requise pour l'analyse IA"
            message="La reconnaissance photographique distante nécessite une connexion active. Vous pouvez toujours ajouter vos ingrédients manuellement dans Mon stock hors ligne."
          />
        </View>
      ) : null}

      {errorMessage ? (
        <View className="mb-4">
          <ErrorState title="Analyse photo" message={errorMessage} />
        </View>
      ) : null}

      {/* ==================================================================== */}
      {/* ÉTAPE 1 : PRISE / SÉLECTION MULTI-PHOTOS + CONSENTEMENT EXPLICITE    */}
      {/* ==================================================================== */}
      {stage === 'select' ? (
        <View>
          <View className="mb-5 rounded-2xl bg-brand-light p-4 dark:bg-green-950/90">
            <Text className="text-lg font-bold text-ink dark:text-white">Scanner mon stock</Text>
            <Text className="mt-1 text-xs leading-5 text-ink-muted dark:text-gray-300">
              Prenez jusqu&apos;à {MAX_SCAN_PHOTOS} photos (frigo, congélateur, placards ou réserve
              au sol). Rien n&apos;est ajouté à votre stock sans votre confirmation.
            </Text>
          </View>

          <View className="mb-4 flex-row gap-3">
            <View className="flex-1">
              <Button
                label="Prendre une photo"
                icon="camera-outline"
                variant="accent"
                fullWidth
                disabled={remainingSlots <= 0 || isPreparingPhoto}
                onPress={() => void handleTakePhoto()}
              />
            </View>
            <View className="flex-1">
              <Button
                label="Galerie (multi)"
                icon="images-outline"
                variant="outline"
                fullWidth
                disabled={remainingSlots <= 0 || isPreparingPhoto}
                onPress={() => void handlePickMultiple()}
              />
            </View>
          </View>

          {isPreparingPhoto ? (
            <LoadingState message="Optimisation et compression des photos..." />
          ) : null}

          {/* Aperçu des photos sélectionnées */}
          {photos.length > 0 ? (
            <Card className="mb-4">
              <View className="mb-3 flex-row items-center justify-between">
                <Text className="text-sm font-bold text-ink dark:text-white">
                  Photos prêtes ({photos.length}/{MAX_SCAN_PHOTOS})
                </Text>
                <Badge label={`Total : ${formatBytesLabel(totalBytes)}`} tone="neutral" />
              </View>
              <View className="flex-row flex-wrap gap-3">
                {photos.map((photo) => (
                  <View key={photo.localId} className="w-[30%] min-w-[92px]">
                    <View className="relative overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700">
                      <Image
                        source={{ uri: photo.uri }}
                        accessibilityLabel="Photo sélectionnée pour analyse"
                        className="h-24 w-full bg-gray-100 dark:bg-gray-800"
                        resizeMode="cover"
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retirer cette photo"
                        hitSlop={6}
                        onPress={() => handleRemovePhoto(photo.localId)}
                        className="absolute right-1 top-1 h-6 w-6 items-center justify-center rounded-full bg-gray-900/75"
                      >
                        <Ionicons name="close" size={14} color="#FFFFFF" />
                      </Pressable>
                    </View>
                    <Text className="mt-1 text-center text-[11px] text-ink-muted dark:text-gray-400">
                      {formatBytesLabel(photo.estimatedBytes)}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : (
            <View className="mb-4">
              <EmptyState
                icon="camera-outline"
                title="Aucune photo sélectionnée"
                description="Cadrez bien les étiquettes et les produits pour limiter les résultats incertains. L'analyse nécessite une connexion Internet."
              />
            </View>
          )}

          {/* Information & consentement obligatoire avant transfert externe */}
          <Card className="mb-5 border-orange-200 dark:border-orange-900">
            <View className="mb-2 flex-row items-center gap-2">
              <Ionicons name="shield-checkmark-outline" size={18} color={theme.accent} />
              <Text className="text-sm font-bold text-ink dark:text-white">
                Confidentialité & consentement
              </Text>
            </View>
            <Text className="text-xs leading-4 text-ink-muted dark:text-gray-300">
              Vos photos seront transmises temporairement à un service externe d&apos;IA (Google
              Gemini ou OpenAI selon la configuration serveur) via notre fonction sécurisée
              uniquement pour identifier les ingrédients visibles. Elles ne sont ni conservées par
              Daily-Meal ni utilisées pour estimer la fraîcheur ou les dates de péremption.
            </Text>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel="J'accepte le transfert temporaire de ces photos pour analyse IA"
              accessibilityState={{ checked: consentAccepted }}
              onPress={() => setConsentAccepted((prev) => !prev)}
              className="mt-3 flex-row items-center gap-2.5 rounded-xl bg-gray-50 p-3 dark:bg-gray-900/70"
            >
              <Ionicons
                name={consentAccepted ? 'checkbox' : 'square-outline'}
                size={22}
                color={consentAccepted ? theme.primary : theme.textSecondary}
              />
              <Text className="flex-1 text-xs font-semibold text-ink dark:text-gray-200">
                J&apos;accepte l&apos;envoi temporaire de ces photos pour identifier mes
                ingrédients.
              </Text>
            </Pressable>
          </Card>

          {quota ? (
            <Text className="mb-3 text-center text-xs text-ink-muted dark:text-gray-400">
              Quota du jour : {quota.remainingToday} / {quota.dailyLimit} analyse(s) restante(s)
            </Text>
          ) : null}

          <View className="gap-3">
            <Button
              label={
                photos.length > 0
                  ? `Analyser ${photos.length} photo${photos.length > 1 ? 's' : ''}`
                  : 'Analyser mes photos'
              }
              icon="sparkles-outline"
              size="lg"
              fullWidth
              disabled={photos.length === 0 || !consentAccepted || isPreparingPhoto}
              onPress={() => void handleAnalyze()}
            />
            <Button
              label="Revenir à l’ajout manuel"
              icon="add-circle-outline"
              variant="ghost"
              fullWidth
              onPress={() => router.back()}
            />
          </View>
        </View>
      ) : null}

      {/* ==================================================================== */}
      {/* ÉTAPE 2 : ANALYSE EN COURS                                           */}
      {/* ==================================================================== */}
      {stage === 'analyzing' ? (
        <View className="py-8">
          <LoadingState message="Analyse sécurisée de vos photos en cours..." />
          <Text className="mt-2 text-center text-xs text-ink-muted dark:text-gray-400">
            Rapprochement avec le catalogue de Daily-Meal et vos ingrédients personnels.
          </Text>
        </View>
      ) : null}

      {/* ==================================================================== */}
      {/* ÉTAPE 3 : CONFIRMATION, CORRECTION & AJOUT MANUEL COMPLÉMENTAIRE     */}
      {/* ==================================================================== */}
      {stage === 'review' ? (
        <View>
          <SectionHeader
            title="Vérifiez les ingrédients détectés"
            subtitle="Seules les lignes cochées seront enregistrées dans Mon stock"
          />

          <View className="mb-4">
            <BannerNotice
              tone="warning"
              icon="eye-outline"
              title="Contrôle humain indispensable"
              message="La fraîcheur et les dates de péremption ne sont jamais déduites d'une photo. Les éléments incertains ou absents du catalogue sont décochés par défaut."
            />
          </View>

          {warnings.length > 0 ? (
            <Card className="mb-4 border-orange-200 dark:border-orange-900">
              <Text className="mb-1 text-xs font-bold text-orange-900 dark:text-orange-200">
                Observations sur les photos :
              </Text>
              {warnings.map((warn, idx) => (
                <Text
                  key={`${idx}-${warn.slice(0, 12)}`}
                  className="text-xs leading-4 text-orange-800 dark:text-orange-300"
                >
                  • {warn}
                </Text>
              ))}
            </Card>
          ) : null}

          {!photoIsUsable || reviewItems.length === 0 ? (
            <View className="mb-4 gap-3">
              <EmptyState
                icon="alert-circle-outline"
                title="Aucun ingrédient identifiable"
                description="La photo semble trop floue, sombre ou ne contient pas d'aliments clairement reconnaissables. Essayez avec un meilleur éclairage ou ajoutez vos produits manuellement."
                actionLabel="Reprendre des photos"
                actionIcon="camera-outline"
                onActionPress={() => setStage('select')}
              />
              <Button
                label="Ajouter des ingrédients manuellement"
                icon="add-circle-outline"
                variant="secondary"
                fullWidth
                onPress={() => setIsManualAddModalOpen(true)}
              />
            </View>
          ) : (
            <View className="mb-5 gap-3">
              {/* Résumé */}
              <Card className="flex-row items-center justify-around py-3">
                <View className="items-center">
                  <Text className="text-lg font-bold text-brand dark:text-green-400">
                    {selectedCount}
                  </Text>
                  <Text className="text-xs text-ink-muted dark:text-gray-400">Confirmés</Text>
                </View>
                <View className="h-8 w-[1px] bg-gray-200 dark:bg-gray-700" />
                <View className="items-center">
                  <Text className="text-lg font-bold text-accent dark:text-orange-400">
                    {uncertainCount}
                  </Text>
                  <Text className="text-xs text-ink-muted dark:text-gray-400">À vérifier</Text>
                </View>
                <View className="h-8 w-[1px] bg-gray-200 dark:bg-gray-700" />
                <View className="items-center">
                  <Text className="text-lg font-bold text-ink dark:text-white">
                    {reviewItems.length}
                  </Text>
                  <Text className="text-xs text-ink-muted dark:text-gray-400">Détectés</Text>
                </View>
              </Card>

              {reviewItems.map((item) => (
                <DetectedIngredientRow
                  key={item.localId}
                  item={item}
                  existingPantryItem={
                    item.matchedIngredient
                      ? pantryByIngredientId.get(item.matchedIngredient.id)
                      : undefined
                  }
                  onChange={handleUpdateReviewItem}
                  onOpenReplaceIngredient={(id) => setReplacingLocalId(id)}
                  onRemove={handleRemoveReviewItem}
                />
              ))}

              <Button
                label="Ajouter un ingrédient oublié"
                icon="add-circle-outline"
                variant="outline"
                fullWidth
                onPress={() => setIsManualAddModalOpen(true)}
              />
            </View>
          )}

          {quota ? (
            <Text className="mb-3 text-center text-xs text-ink-muted dark:text-gray-400">
              Quota du jour : {quota.remainingToday} / {quota.dailyLimit} analyse(s) restante(s)
            </Text>
          ) : null}

          <View className="gap-3">
            {reviewItems.length > 0 ? (
              <Button
                label={`Enregistrer (${selectedCount}) et voir mes recettes`}
                icon="checkmark-circle-outline"
                size="lg"
                fullWidth
                disabled={selectedCount === 0 || isSaving}
                isLoading={isSaving}
                onPress={() => void handleConfirmAndSave()}
              />
            ) : null}
            <Button
              label="Reprendre / analyser d'autres photos"
              icon="camera-outline"
              variant="outline"
              fullWidth
              disabled={isSaving}
              onPress={() => {
                setErrorMessage(null);
                setStage('select');
              }}
            />
          </View>
        </View>
      ) : null}

      {/* Modale pour corriger le rapprochement d'une ligne détectée */}
      <IngredientAutocompleteModal
        visible={replacingLocalId !== null}
        onClose={() => setReplacingLocalId(null)}
        onSelectIngredient={handleReplaceMatch}
      />

      {/* Modale pour ajouter un ingrédient oublié par l'IA */}
      <IngredientAutocompleteModal
        visible={isManualAddModalOpen}
        excludedIngredientIds={reviewItems
          .map((i) => i.matchedIngredient?.id)
          .filter((id): id is string => Boolean(id))}
        onClose={() => setIsManualAddModalOpen(false)}
        onSelectIngredient={handleAddManualItemToReview}
      />
    </ScreenContainer>
  );
}
