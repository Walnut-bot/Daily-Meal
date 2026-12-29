import { Stack } from 'expo-router';

import { useAppTheme } from '@/theme/use-app-theme';

export default function AuthLayout() {
  const { theme } = useAppTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Screen name="sign-in" options={{ title: 'Connexion', headerBackVisible: false }} />
      <Stack.Screen name="sign-up" options={{ title: 'Créer un compte' }} />
      <Stack.Screen name="forgot-password" options={{ title: 'Mot de passe oublié' }} />
      <Stack.Screen name="reset-password" options={{ title: 'Nouveau mot de passe' }} />
    </Stack>
  );
}
