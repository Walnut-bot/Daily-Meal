import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Text, View } from 'react-native';

import {
  BannerNotice,
  Button,
  Card,
  ErrorState,
  ScreenContainer,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { type ResetPasswordFormValues, resetPasswordSchema } from '@/lib/validation/auth.schema';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { user, updatePassword, clearPasswordRecovery } = useAuth();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setErrorMessage(null);
    try {
      await updatePassword(values.password);
      clearPasswordRecovery();
      setIsSuccess(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossible de mettre à jour votre mot de passe. Veuillez réessayer.',
      );
    }
  };

  if (!user) {
    return (
      <ScreenContainer>
        <ErrorState
          title="Lien expiré ou invalide"
          message="Aucune session de récupération active n'a été détectée. Demandez un nouveau lien de réinitialisation."
          onRetry={() => router.replace('/(auth)/forgot-password')}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer withKeyboardAvoiding>
      <View className="mb-6 mt-2">
        <Text className="text-2xl font-bold text-ink dark:text-white">
          Choisir un nouveau mot de passe
        </Text>
        <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
          Définissez un nouveau mot de passe sécurisé pour votre compte ({user.email}).
        </Text>
      </View>

      {errorMessage ? (
        <View className="mb-4">
          <ErrorState title="Mise à jour impossible" message={errorMessage} />
        </View>
      ) : null}

      {isSuccess ? (
        <View className="gap-4">
          <BannerNotice
            icon="checkmark-circle-outline"
            title="Mot de passe mis à jour"
            message="Votre nouveau mot de passe est enregistré."
          />
          <Button
            label="Accéder à mon espace"
            icon="arrow-forward-outline"
            fullWidth
            onPress={() => router.replace('/(tabs)')}
          />
        </View>
      ) : (
        <Card>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Nouveau mot de passe"
                requiredMark
                isPassword
                placeholder="8 caractères minimum"
                autoCapitalize="none"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.password?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Confirmer le nouveau mot de passe"
                requiredMark
                isPassword
                placeholder="Répétez votre mot de passe"
                autoCapitalize="none"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.confirmPassword?.message}
              />
            )}
          />

          <Button
            label="Enregistrer le mot de passe"
            icon="save-outline"
            fullWidth
            isLoading={isSubmitting}
            onPress={handleSubmit(onSubmit)}
          />
        </Card>
      )}
    </ScreenContainer>
  );
}
