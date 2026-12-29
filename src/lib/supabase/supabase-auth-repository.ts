import type { SupabaseClient, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';

import type {
  AuthEventType,
  AuthRepository,
  AuthUser,
  SignUpResult,
} from '@/domain/ports/auth-repository';
import { mapAuthErrorToFrench } from '@/features/auth/auth-errors';
import { extractAuthParamsFromUrl } from '@/features/auth/auth-url';

import { getSupabaseClient } from './client';
import type { Database } from './database.types';

export class SupabaseAuthRepository implements AuthRepository {
  private readonly client: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.client = client ?? getSupabaseClient();
  }

  private async mapUserWithProfile(user: User): Promise<AuthUser> {
    const fallbackName =
      typeof user.user_metadata?.display_name === 'string'
        ? user.user_metadata.display_name.trim() || null
        : null;

    const { data: profile } = await this.client
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle();

    return {
      id: user.id,
      email: user.email ?? '',
      displayName: profile?.display_name ?? fallbackName,
    };
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const {
      data: { session },
      error: sessionError,
    } = await this.client.auth.getSession();

    if (sessionError || !session?.user) {
      return null;
    }

    return this.mapUserWithProfile(session.user);
  }

  async signInWithPassword(email: string, password: string): Promise<AuthUser> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      throw new Error(mapAuthErrorToFrench(error));
    }

    return this.mapUserWithProfile(data.user);
  }

  async signUpWithPassword(
    email: string,
    password: string,
    displayName: string,
  ): Promise<SignUpResult> {
    const trimmedName = displayName.trim();
    const emailRedirectTo = Linking.createURL('/');

    const { data, error } = await this.client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo,
        data: {
          display_name: trimmedName,
        },
      },
    });

    if (error) {
      throw new Error(mapAuthErrorToFrench(error));
    }

    // Lorsque la confirmation e-mail est activée et que l'adresse existe déjà,
    // Supabase retourne parfois un objet user avec `identities: []` pour éviter l'énumération.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('Un compte existe déjà avec cette adresse e-mail.');
    }

    if (!data.session || !data.user) {
      return {
        user: null,
        requiresEmailConfirmation: true,
      };
    }

    const mappedUser = await this.mapUserWithProfile(data.user);
    return {
      user: mappedUser,
      requiresEmailConfirmation: false,
    };
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) {
      throw new Error(mapAuthErrorToFrench(error));
    }
  }

  async sendPasswordResetEmail(email: string, redirectTo?: string): Promise<void> {
    const targetRedirect = redirectTo ?? Linking.createURL('reset-password');
    const { error } = await this.client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: targetRedirect,
    });

    if (error) {
      throw new Error(mapAuthErrorToFrench(error));
    }
  }

  async updatePassword(newPassword: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      throw new Error(mapAuthErrorToFrench(error));
    }
  }

  async updateDisplayName(userId: string, displayName: string): Promise<AuthUser> {
    const cleanName = displayName.trim();
    const { error: profileError } = await this.client
      .from('profiles')
      .update({ display_name: cleanName })
      .eq('id', userId);

    if (profileError) {
      throw new Error('Impossible de mettre à jour votre profil.');
    }

    const { data: authData, error: userError } = await this.client.auth.getUser();
    if (userError || !authData.user) {
      throw new Error(mapAuthErrorToFrench(userError));
    }

    return {
      id: authData.user.id,
      email: authData.user.email ?? '',
      displayName: cleanName,
    };
  }

  async setSessionFromUrl(url: string): Promise<{ handled: boolean; isPasswordRecovery: boolean }> {
    const params = extractAuthParamsFromUrl(url);
    const accessToken = params.access_token;
    const refreshToken = params.refresh_token;
    const type = params.type;

    if (!accessToken || !refreshToken) {
      return { handled: false, isPasswordRecovery: false };
    }

    const { error } = await this.client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (error) {
      throw new Error(mapAuthErrorToFrench(error));
    }

    return {
      handled: true,
      isPasswordRecovery: type === 'recovery',
    };
  }

  async deleteAccount(): Promise<void> {
    const {
      data: { session },
    } = await this.client.auth.getSession();

    if (!session?.access_token) {
      throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
    }

    const { error } = await this.client.functions.invoke('delete-account', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });

    if (error) {
      throw new Error('La suppression du compte a échoué. Vérifiez votre connexion et réessayez.');
    }

    // Nettoyage local immédiat des jetons chiffrés dans SecureStore
    await this.client.auth.signOut({ scope: 'local' });
  }

  onAuthStateChange(callback: (event: AuthEventType, user: AuthUser | null) => void): () => void {
    const {
      data: { subscription },
    } = this.client.auth.onAuthStateChange((event, session) => {
      const mappedEvent: AuthEventType =
        event === 'INITIAL_SESSION' ||
        event === 'SIGNED_IN' ||
        event === 'SIGNED_OUT' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        event === 'PASSWORD_RECOVERY'
          ? event
          : 'SIGNED_IN';

      if (!session?.user) {
        callback(mappedEvent, null);
        return;
      }

      // Ne jamais bloquer le callback synchrone interne de GoTrueClient avec un await direct
      setTimeout(() => {
        void this.mapUserWithProfile(session.user)
          .then((authUser) => callback(mappedEvent, authUser))
          .catch(() =>
            callback(mappedEvent, {
              id: session.user.id,
              email: session.user.email ?? '',
              displayName: null,
            }),
          );
      }, 0);
    });

    return () => {
      subscription.unsubscribe();
    };
  }
}
