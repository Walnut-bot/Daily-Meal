import '../global.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ErrorBoundaryProps, Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, LoadingState, ScreenContainer } from '@/components/ui';
import { AuthProvider, useAuth } from '@/features/auth/auth-context';
import { resolveAuthRedirect } from '@/features/auth/auth-guard';
import { SyncProvider } from '@/features/sync/SyncProvider';
import { useAppTheme } from '@/theme/use-app-theme';

function RootNavigation() {
  const { isDark, theme } = useAppTheme();
  const { user, isInitializing, isPasswordRecovery } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  const segmentList: readonly string[] = segments;
  const topSegment = segmentList[0];
  const secondSegment = segmentList[1];

  useEffect(() => {
    if (isInitializing) return;

    const redirectTarget = resolveAuthRedirect({
      isAuthenticated: Boolean(user),
      isPasswordRecovery,
      topSegment,
      secondSegment,
    });

    if (redirectTarget) {
      router.replace(redirectTarget);
    }
  }, [isInitializing, isPasswordRecovery, router, secondSegment, topSegment, user]);

  if (isInitializing) {
    return (
      <ScreenContainer scrollable={false} useSafeAreaTop contentClassName="justify-center">
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoadingState message="Restauration de votre session sécurisée..." />
      </ScreenContainer>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.textPrimary,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="recommendations" options={{ title: 'Que cuisiner ?' }} />
        <Stack.Screen name="scan-stock" options={{ title: 'Scanner mon stock' }} />
        <Stack.Screen name="recipes/new" options={{ title: 'Nouvelle recette' }} />
        <Stack.Screen name="recipes/[id]/index" options={{ title: 'Détail de la recette' }} />
        <Stack.Screen name="recipes/[id]/edit" options={{ title: 'Modifier la recette' }} />
        <Stack.Screen name="profile" options={{ title: 'Mon profil' }} />
        <Stack.Screen name="settings" options={{ title: 'Paramètres' }} />
        <Stack.Screen name="privacy" options={{ title: 'Politique de confidentialité' }} />
      </Stack>
    </>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ScreenContainer scrollable={false} useSafeAreaTop contentClassName="justify-center px-6">
      <View className="items-center rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800">
        <Text className="text-center text-lg font-bold text-ink dark:text-white">
          Une erreur inattendue est survenue
        </Text>
        <Text className="mt-2 text-center text-sm leading-5 text-ink-muted dark:text-gray-300">
          Vos données enregistrées sont conservées. Vous pouvez relancer l&apos;affichage
          ci-dessous.
        </Text>
        {__DEV__ && error.message ? (
          <Text className="mt-3 text-center text-xs text-red-600 dark:text-red-400">
            {error.message}
          </Text>
        ) : null}
        <View className="mt-5 w-full">
          <Button label="Réessayer" icon="refresh-outline" fullWidth onPress={retry} />
        </View>
      </View>
    </ScreenContainer>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 5 min de fraîcheur pour limiter les requêtes répétées et réutiliser les URLs signées Storage (TTL 1 h)
            staleTime: 5 * 60_000,
            gcTime: 30 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SyncProvider>
            <RootNavigation />
          </SyncProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
