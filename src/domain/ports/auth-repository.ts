export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
}

export interface SignUpResult {
  user: AuthUser | null;
  requiresEmailConfirmation: boolean;
}

export type AuthEventType =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED'
  | 'PASSWORD_RECOVERY';

export interface AuthRepository {
  getCurrentUser(): Promise<AuthUser | null>;
  signInWithPassword(email: string, password: string): Promise<AuthUser>;
  signUpWithPassword(email: string, password: string, displayName: string): Promise<SignUpResult>;
  signOut(): Promise<void>;
  sendPasswordResetEmail(email: string, redirectTo?: string): Promise<void>;
  updatePassword(newPassword: string): Promise<void>;
  updateDisplayName(userId: string, displayName: string): Promise<AuthUser>;
  setSessionFromUrl(url: string): Promise<{ handled: boolean; isPasswordRecovery: boolean }>;
  deleteAccount(): Promise<void>;
  onAuthStateChange(callback: (event: AuthEventType, user: AuthUser | null) => void): () => void;
}
