import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Text, View } from 'react-native';

import {
  Badge,
  BannerNotice,
  Button,
  Card,
  ErrorState,
  ScreenContainer,
  SectionHeader,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import {
  type DeleteAccountConfirmationValues,
  deleteAccountConfirmationSchema,
  type UpdateProfileFormValues,
  updateProfileSchema,
} from '@/lib/validation/auth.schema';
import { useAppTheme } from '@/theme/use-app-theme';

export default function ProfileScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const { user, signOut, updateDisplayName, deleteAccount } = useAuth();

  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isDeleteZoneOpen, setIsDeleteZoneOpen] = useState(false);

  const profileForm = useForm<UpdateProfileFormValues>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      displayName: user?.displayName ?? '',
    },
  });

  const deleteForm = useForm<DeleteAccountConfirmationValues>({
    resolver: zodResolver(deleteAccountConfirmationSchema),
    defaultValues: {
      confirmationText: '',
    },
  });

  useEffect(() => {
    profileForm.reset({ displayName: user?.displayName ?? '' });
  }, [profileForm, user?.displayName]);

  const handleSaveProfile = async (values: UpdateProfileFormValues) => {
    setErrorMessage(null);
    setProfileNotice(null);
    try {
      await updateDisplayName(values.displayName);
      setProfileNotice('Votre nom d’affichage a été mis à jour.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Échec de la mise à jour du profil.');
    }
  };

  const handleSignOut = async () => {
    setErrorMessage(null);
    setIsSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/sign-in');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'La déconnexion a échoué.');
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setErrorMessage(null);
    try {
      await deleteAccount();
      router.replace('/(auth)/sign-in');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Impossible de supprimer le compte pour le moment.',
      );
    }
  };

  if (!user) {
    return null;
  }

  return (
    <ScreenContainer withKeyboardAvoiding>
      {errorMessage ? (
        <View className="mb-4">
          <ErrorState message={errorMessage} />
        </View>
      ) : null}

      {profileNotice ? (
        <View className="mb-4">
          <BannerNotice
            icon="checkmark-circle-outline"
            title="Profil enregistré"
            message={profileNotice}
          />
        </View>
      ) : null}

      {/* Carte identité */}
      <Card className="mb-6 items-center py-6">
        <View className="mb-3 h-16 w-16 items-center justify-center rounded-full bg-brand-light dark:bg-green-900/70">
          <Ionicons name="person-outline" size={30} color={theme.primary} />
        </View>
        <Badge label="Session chiffrée active" tone="ready" />
        <Text className="mt-3 text-lg font-bold text-ink dark:text-white">
          {user.displayName ?? 'Mon compte'}
        </Text>
        <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">{user.email}</Text>
      </Card>

      {/* Modification du profil */}
      <View className="mb-6">
        <SectionHeader
          title="Informations publiques"
          subtitle="Nom affiché dans votre espace personnel"
        />
        <Card>
          <Controller
            control={profileForm.control}
            name="displayName"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Prénom ou pseudonyme"
                requiredMark
                placeholder="Ex. Camille"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={profileForm.formState.errors.displayName?.message}
              />
            )}
          />
          <Button
            label="Enregistrer les modifications"
            icon="save-outline"
            size="sm"
            isLoading={profileForm.formState.isSubmitting}
            onPress={profileForm.handleSubmit(handleSaveProfile)}
          />
        </Card>
      </View>

      {/* Navigation Paramètres & Déconnexion */}
      <View className="mb-6 gap-3">
        <Button
          label="Paramètres d'affichage (Clair / Sombre)"
          icon="settings-outline"
          variant="secondary"
          fullWidth
          onPress={() => router.push('/settings')}
        />
        <Button
          label="Se déconnecter"
          icon="log-out-outline"
          variant="outline"
          fullWidth
          isLoading={isSigningOut}
          onPress={() => void handleSignOut()}
        />
      </View>

      {/* Zone de danger : Suppression irréversible du compte et des données */}
      <View className="mb-4">
        <SectionHeader
          title="Suppression du compte"
          subtitle="Action irréversible conforme au droit à l'effacement"
        />
        <Card className="border-red-200 dark:border-red-900">
          <Text className="text-xs leading-5 text-ink-muted dark:text-gray-300">
            La suppression de votre compte Daily-Meal efface définitivement votre profil, vos
            recettes personnelles, vos ingrédients personnalisés, votre stock, vos plannings et vos
            listes de courses.
          </Text>

          {!isDeleteZoneOpen ? (
            <View className="mt-4">
              <Button
                label="Supprimer mon compte et mes données"
                icon="trash-outline"
                variant="danger"
                size="sm"
                onPress={() => setIsDeleteZoneOpen(true)}
              />
            </View>
          ) : (
            <View className="mt-4">
              <Controller
                control={deleteForm.control}
                name="confirmationText"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Saisissez SUPPRIMER pour confirmer"
                    requiredMark
                    placeholder="SUPPRIMER"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={deleteForm.formState.errors.confirmationText?.message}
                  />
                )}
              />
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button
                    label="Annuler"
                    variant="outline"
                    size="sm"
                    fullWidth
                    onPress={() => {
                      setIsDeleteZoneOpen(false);
                      deleteForm.reset();
                    }}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Confirmer la suppression"
                    icon="trash-outline"
                    variant="danger"
                    size="sm"
                    fullWidth
                    isLoading={deleteForm.formState.isSubmitting}
                    onPress={deleteForm.handleSubmit(handleConfirmDeleteAccount)}
                  />
                </View>
              </View>
            </View>
          )}
        </Card>
      </View>
    </ScreenContainer>
  );
}
