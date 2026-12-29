import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, Text, View } from 'react-native';

import { Button, Card, ErrorState, ScreenContainer, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { type SignInFormValues, signInSchema } from '@/lib/validation/auth.schema';

export default function SignInScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values: SignInFormValues) => {
    setAuthError(null);
    try {
      await signIn(values.email, values.password);
      router.replace('/(tabs)');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'La connexion a échoué. Veuillez réessayer.',
      );
    }
  };

  return (
    <ScreenContainer withKeyboardAvoiding>
      <View className="mb-6 mt-2">
        <Text className="text-xs font-bold uppercase tracking-wider text-brand dark:text-green-400">
          Daily-Meal
        </Text>
        <Text className="mt-1 text-2xl font-bold text-ink dark:text-white">
          Ravi de vous revoir
        </Text>
        <Text className="mt-1 text-sm text-ink-muted dark:text-gray-400">
          Connectez-vous pour accéder à vos recettes personnelles, votre stock et votre planning.
        </Text>
      </View>

      {authError ? (
        <View className="mb-4">
          <ErrorState title="Connexion impossible" message={authError} />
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

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Mot de passe"
              requiredMark
              isPassword
              placeholder="Votre mot de passe"
              autoCapitalize="none"
              autoComplete="password"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.password?.message}
            />
          )}
        />

        <View className="mb-4 items-end">
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Mot de passe oublié"
            hitSlop={8}
            onPress={() => router.push('/(auth)/forgot-password')}
          >
            <Text className="text-xs font-semibold text-brand dark:text-green-400">
              Mot de passe oublié ?
            </Text>
          </Pressable>
        </View>

        <Button
          label="Se connecter"
          icon="log-in-outline"
          fullWidth
          isLoading={isSubmitting}
          onPress={handleSubmit(onSubmit)}
        />
      </Card>

      <View className="mt-6 flex-row items-center justify-center gap-1.5">
        <Text className="text-sm text-ink-muted dark:text-gray-400">Pas encore de compte ?</Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Créer un compte"
          hitSlop={8}
          onPress={() => router.push('/(auth)/sign-up')}
        >
          <Text className="text-sm font-bold text-brand dark:text-green-400">S&apos;inscrire</Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}
