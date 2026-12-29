import { zodResolver } from '@hookform/resolvers/zod';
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
import { type ForgotPasswordFormValues, forgotPasswordSchema } from '@/lib/validation/auth.schema';

export default function ForgotPasswordScreen() {
  const { sendPasswordResetEmail } = useAuth();
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: '',
    },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setAuthError(null);
    setSubmittedEmail(null);
    try {
      await sendPasswordResetEmail(values.email);
      setSubmittedEmail(values.email.trim());
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : "Impossible d'envoyer l'e-mail de réinitialisation. Veuillez réessayer.",
      );
    }
  };

  return (
    <ScreenContainer withKeyboardAvoiding>
      <View className="mb-6 mt-2">
        <Text className="text-2xl font-bold text-ink dark:text-white">
          Réinitialiser mon mot de passe
        </Text>
        <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
          Saisissez l&apos;adresse e-mail associée à votre compte pour recevoir un lien sécurisé de
          réinitialisation.
        </Text>
      </View>

      {authError ? (
        <View className="mb-4">
          <ErrorState title="Envoi impossible" message={authError} />
        </View>
      ) : null}

      {submittedEmail ? (
        <View className="mb-4">
          <BannerNotice
            icon="checkmark-circle-outline"
            title="Lien envoyé si un compte existe"
            message={`Si un compte correspond à « ${submittedEmail} », vous recevrez un e-mail contenant le lien permettant de définir un nouveau mot de passe.`}
          />
        </View>
      ) : null}

      <Card>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Adresse e-mail"
              requiredMark
              placeholder="vous@exemple.fr"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.email?.message}
            />
          )}
        />

        <Button
          label="Envoyer le lien"
          icon="send-outline"
          fullWidth
          isLoading={isSubmitting}
          onPress={handleSubmit(onSubmit)}
        />
      </Card>
    </ScreenContainer>
  );
}
