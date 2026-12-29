/**
 * Convertit une erreur brute d'authentification ou réseau en un message utilisateur
 * clair en français, sans jamais exposer de détails techniques internes ni de jetons.
 */
export function mapAuthErrorToFrench(error: unknown): string {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : '';

  const normalized = rawMessage.toLowerCase();

  if (
    normalized.includes('invalid login credentials') ||
    normalized.includes('invalid_credentials')
  ) {
    return 'Identifiants incorrects. Vérifiez votre adresse e-mail et votre mot de passe.';
  }

  if (normalized.includes('email not confirmed')) {
    return 'Votre adresse e-mail n’a pas encore été confirmée. Consultez votre boîte de réception.';
  }

  if (
    normalized.includes('user already registered') ||
    normalized.includes('already been registered')
  ) {
    return 'Un compte existe déjà avec cette adresse e-mail.';
  }

  if (normalized.includes('password should be at least') || normalized.includes('weak_password')) {
    return 'Le mot de passe choisi est trop faible (8 caractères minimum).';
  }

  if (normalized.includes('new password should be different')) {
    return 'Le nouveau mot de passe doit être différent de votre mot de passe actuel.';
  }

  if (
    normalized.includes('rate limit') ||
    normalized.includes('too many requests') ||
    normalized.includes('over_email_send_rate_limit')
  ) {
    return 'Trop de tentatives rapprochées. Veuillez patienter quelques minutes avant de réessayer.';
  }

  if (
    normalized.includes('network request failed') ||
    normalized.includes('failed to fetch') ||
    normalized.includes('fetch failed')
  ) {
    return 'Impossible de contacter le serveur. Vérifiez votre connexion Internet.';
  }

  if (normalized.includes('configuration supabase manquante')) {
    return rawMessage;
  }

  return 'Une erreur est survenue lors de l’opération d’authentification. Veuillez réessayer.';
}
