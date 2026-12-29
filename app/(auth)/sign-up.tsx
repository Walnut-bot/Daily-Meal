import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, Text, View } from 'react-native';

import {
  BannerNotice,
  Button,
  Card,
  ErrorState,
  ScreenContainer,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { type SignUpFormValues, signUpSchema } from '@/lib/validation/auth.schema';

export default function SignUpScreen() {
  const router = useRouter();
  const { signUp } = useAuth();
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: SignUpFormValues) => {
    setAuthError(null);
    setPendingConfirmationEmail(null);
    try {
      const result = await signUp(values.email, values.password, values.displayName);
      if (result.requiresEmailConfirmation) {
        setPendingConfirmationEmail(values.email.trim());
        return;
      }
      router.replace('/(tabs)');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "L'inscription a échoué. Veuillez réessayer.",
      );
    }
  };

  return (
    <ScreenContainer withKeyboardAvoiding>
      <View className="mb-6 mt-2">
        <Text className="text-2xl font-bold text-ink dark:text-white">Créer mon espace</Text>
        <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
          Constituez votre catalogue personnel de recettes et gérez tout votre stock
          d&apos;ingrédients en toute confidentialité.
        </Text>
      </View>

      {authError ? (
        <View className="mb-4">
          <ErrorState title="Inscription impossible" message={authError} />
        </View>
      ) : null}

      {pendingConfirmationEmail ? (
        <View className="mb-4 gap-3">
          <BannerNotice
            icon="mail-unread-outline"
            title="Confirmez votre adresse e-mail"
            message={`Un lien d'activation vient d'être envoyé à « ${pendingConfirmationEmail} ». Cliquez dessus puis revenez vous connecter.`}
          />
          <Button
            label="Aller à l'écran de connexion"
            icon="log-in-outline"
            variant="secondary"
            fullWidth
            onPress={() => router.replace('/(auth)/sign-in')}
          />
        </View>
      ) : null}

      <Card>
        <Controller
          control={control}
          name="displayName"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Prénom ou pseudonyme"
              requiredMark
              placeholder="Ex. Camille"
              autoCapitalize="words"
              autoComplete="name"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.displayName?.message}
            />
          )}
        />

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

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Mot de passe"
              requiredMark
              isPassword
              placeholder="8 caractères minimum"
              autoCapitalize="none"
              helperText="Utilisez au moins 8 caractères."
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
              label="Confirmer le mot de passe"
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
          label="Créer mon compte"
          icon="person-add-outline"
          fullWidth
          isLoading={isSubmitting}
          onPress={handleSubmit(onSubmit)}
        />
      </Card>

      <View className="mt-6 flex-row items-center justify-center gap-1.5">
        <Text className="text-sm text-ink-muted dark:text-gray-400">Déjà inscrit ?</Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Aller à la connexion"
          hitSlop={8}
          onPress={() => router.back()}
        >
          <Text className="text-sm font-bold text-brand dark:text-green-400">Se connecter</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Consulter la politique de confidentialité"
        hitSlop={8}
        onPress={() => router.push('/privacy')}
        className="mt-4 self-center"
      >
        <Text className="text-xs text-ink-muted underline dark:text-gray-400">
          Politique de confidentialité
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}
