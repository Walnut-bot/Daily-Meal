export interface AuthGuardInput {
  isAuthenticated: boolean;
  isPasswordRecovery: boolean;
  topSegment: string | undefined;
  secondSegment: string | undefined;
}

export type AuthGuardRedirectTarget =
  '/(auth)/sign-in' | '/(auth)/reset-password' | '/(tabs)' | null;

/**
 * Détermine de manière déterministe si la route courante doit être redirigée
 * selon l'état d'authentification et le flux éventuel de récupération de mot de passe.
 */
export function resolveAuthRedirect({
  isAuthenticated,
  isPasswordRecovery,
  topSegment,
  secondSegment,
}: AuthGuardInput): AuthGuardRedirectTarget {
  const isInAuthGroup = topSegment === '(auth)';
  const isPublicPrivacyScreen = topSegment === 'privacy';
  const isOnResetPasswordScreen = isInAuthGroup && secondSegment === 'reset-password';

  if (isPublicPrivacyScreen) {
    return null;
  }

  if (!isAuthenticated) {
    return isInAuthGroup ? null : '/(auth)/sign-in';
  }

  if (isPasswordRecovery) {
    return isOnResetPasswordScreen ? null : '/(auth)/reset-password';
  }

  if (isInAuthGroup && !isOnResetPasswordScreen) {
    return '/(tabs)';
  }

  return null;
}
