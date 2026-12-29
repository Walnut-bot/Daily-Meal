import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';

import type { AuthRepository, AuthUser, SignUpResult } from '@/domain/ports/auth-repository';
import { getSupabaseClient } from '@/lib/supabase/client';
import { hasSupabasePublicEnv } from '@/lib/supabase/env';
import { clearUserLocalData } from '@/lib/sqlite/database';
import { SupabaseAuthRepository } from '@/lib/supabase/supabase-auth-repository';
import { useSyncStore } from '@/store/sync-store';

export interface AuthContextValue {
  user: AuthUser | null;
  isInitializing: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  signUp: (email: string, password: string, displayName: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  sendPasswordResetEmail: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<AuthUser>;
  deleteAccount: () => Promise<void>;
  clearPasswordRecovery: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  repository?: AuthRepository | undefined;
}

export function AuthProvider({ children, repository }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const authRepo = useMemo<AuthRepository | null>(() => {
    if (repository) return repository;
    if (!hasSupabasePublicEnv()) return null;
    return new SupabaseAuthRepository();
  }, [repository]);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => Boolean(authRepo));
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  // Rafraîchissement automatique du jeton JWT lorsque l'application revient au premier plan
  useEffect(() => {
    if (!hasSupabasePublicEnv()) return;

    const supabase = getSupabaseClient();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void supabase.auth.startAutoRefresh();
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  // Hydratation initiale de la session chiffrée + écoute des changements d'état Auth
  useEffect(() => {
    if (!authRepo) {
      return;
    }

    let isMounted = true;

    void authRepo
      .getCurrentUser()
      .then((currentUser) => {
        if (isMounted) {
          setUser(currentUser);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsInitializing(false);
        }
      });

    const unsubscribe = authRepo.onAuthStateChange((event, nextUser) => {
      if (!isMounted) return;
      setUser(nextUser);

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
        useSyncStore.getState().reset();
        queryClient.clear();
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [authRepo, queryClient]);

  // Réception des liens profonds (confirmation d'e-mail ou réinitialisation de mot de passe)
  useEffect(() => {
    if (!authRepo) return;

    const handleDeepLink = async (url: string | null) => {
      if (!url) return;
      try {
        const result = await authRepo.setSessionFromUrl(url);
        if (result.handled && result.isPasswordRecovery) {
          setIsPasswordRecovery(true);
        }
      } catch {
        // Lien expiré ou non destiné à l'authentification
      }
    };

    void Linking.getInitialURL().then(handleDeepLink);
    const linkSub = Linking.addEventListener('url', (event) => {
      void handleDeepLink(event.url);
    });

    return () => {
      linkSub.remove();
    };
  }, [authRepo]);

  const ensureRepo = useCallback((): AuthRepository => {
    if (!authRepo) {
      throw new Error(
        'Configuration Supabase manquante : définissez EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY dans .env.',
      );
    }
    return authRepo;
  }, [authRepo]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const signedInUser = await ensureRepo().signInWithPassword(email, password);
      setUser(signedInUser);
      return signedInUser;
    },
    [ensureRepo],
  );

  const signUp = useCallback(
    async (email: string, password: string, displayName: string): Promise<SignUpResult> => {
      const result = await ensureRepo().signUpWithPassword(email, password, displayName);
      if (result.user) {
        setUser(result.user);
      }
      return result;
    },
    [ensureRepo],
  );

  const signOut = useCallback(async (): Promise<void> => {
    const currentUserId = user?.id;
    await ensureRepo().signOut();
    if (currentUserId) {
      await clearUserLocalData(currentUserId);
    }
    useSyncStore.getState().reset();
    setUser(null);
    setIsPasswordRecovery(false);
    queryClient.clear();
  }, [ensureRepo, queryClient, user?.id]);

  const sendPasswordResetEmail = useCallback(
    async (email: string): Promise<void> => {
      await ensureRepo().sendPasswordResetEmail(email);
    },
    [ensureRepo],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<void> => {
      await ensureRepo().updatePassword(newPassword);
      setIsPasswordRecovery(false);
    },
    [ensureRepo],
  );

  const updateDisplayName = useCallback(
    async (displayName: string): Promise<AuthUser> => {
      if (!user) {
        throw new Error('Vous devez être connecté pour modifier votre profil.');
      }
      const updated = await ensureRepo().updateDisplayName(user.id, displayName);
      setUser(updated);
      return updated;
    },
    [ensureRepo, user],
  );

  const deleteAccount = useCallback(async (): Promise<void> => {
    const currentUserId = user?.id;
    await ensureRepo().deleteAccount();
    if (currentUserId) {
      await clearUserLocalData(currentUserId);
    }
    useSyncStore.getState().reset();
    setUser(null);
    setIsPasswordRecovery(false);
    queryClient.clear();
  }, [ensureRepo, queryClient, user?.id]);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isInitializing,
      isPasswordRecovery,
      signIn,
      signUp,
      signOut,
      sendPasswordResetEmail,
      updatePassword,
      updateDisplayName,
      deleteAccount,
      clearPasswordRecovery,
    }),
    [
      user,
      isInitializing,
      isPasswordRecovery,
      signIn,
      signUp,
      signOut,
      sendPasswordResetEmail,
      updatePassword,
      updateDisplayName,
      deleteAccount,
      clearPasswordRecovery,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé à l’intérieur d’un AuthProvider.');
  }
  return ctx;
}
