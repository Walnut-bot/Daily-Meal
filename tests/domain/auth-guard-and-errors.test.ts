import { describe, expect, it } from 'vitest';

import { mapAuthErrorToFrench } from '@/features/auth/auth-errors';
import { resolveAuthRedirect } from '@/features/auth/auth-guard';
import { extractAuthParamsFromUrl } from '@/features/auth/auth-url';

describe('resolveAuthRedirect (protection des écrans privés)', () => {
  it('redirects unauthenticated users from private tabs, profile, settings or recipe details to sign-in', () => {
    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: '(tabs)',
        secondSegment: 'recipes',
      }),
    ).toBe('/(auth)/sign-in');

    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: 'profile',
        secondSegment: undefined,
      }),
    ).toBe('/(auth)/sign-in');

    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: 'recipes',
        secondSegment: '[id]',
      }),
    ).toBe('/(auth)/sign-in');
  });

  it('keeps unauthenticated users on auth screens without redirect loops', () => {
    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: '(auth)',
        secondSegment: 'sign-in',
      }),
    ).toBeNull();

    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: '(auth)',
        secondSegment: 'sign-up',
      }),
    ).toBeNull();
  });

  it('allows unauthenticated access to the public privacy policy screen', () => {
    expect(
      resolveAuthRedirect({
        isAuthenticated: false,
        isPasswordRecovery: false,
        topSegment: 'privacy',
        secondSegment: undefined,
      }),
    ).toBeNull();
  });

  it('redirects authenticated users away from sign-in/sign-up to main tabs', () => {
    expect(
      resolveAuthRedirect({
        isAuthenticated: true,
        isPasswordRecovery: false,
        topSegment: '(auth)',
        secondSegment: 'sign-in',
      }),
    ).toBe('/(tabs)');
  });

  it('routes password recovery sessions directly to reset-password screen', () => {
    expect(
      resolveAuthRedirect({
        isAuthenticated: true,
        isPasswordRecovery: true,
        topSegment: '(tabs)',
        secondSegment: 'index',
      }),
    ).toBe('/(auth)/reset-password');

    expect(
      resolveAuthRedirect({
        isAuthenticated: true,
        isPasswordRecovery: true,
        topSegment: '(auth)',
        secondSegment: 'reset-password',
      }),
    ).toBeNull();
  });
});

describe('mapAuthErrorToFrench', () => {
  it('translates common Supabase Auth errors without leaking internals', () => {
    expect(mapAuthErrorToFrench(new Error('Invalid login credentials'))).toMatch(
      /Identifiants incorrects/,
    );
    expect(mapAuthErrorToFrench(new Error('Email not confirmed'))).toMatch(/confirmée/);
    expect(mapAuthErrorToFrench(new Error('User already registered'))).toMatch(/existe déjà/);
    expect(mapAuthErrorToFrench(new Error('over_email_send_rate_limit'))).toMatch(
      /Trop de tentatives/,
    );
    expect(mapAuthErrorToFrench(new Error('Network request failed'))).toMatch(/connexion Internet/);
  });
});

describe('extractAuthParamsFromUrl', () => {
  it('extracts hash and query tokens from Supabase deep links', () => {
    const params = extractAuthParamsFromUrl(
      'monfrigo://reset-password?source=email#access_token=jwt123&refresh_token=ref456&type=recovery',
    );

    expect(params.source).toBe('email');
    expect(params.access_token).toBe('jwt123');
    expect(params.refresh_token).toBe('ref456');
    expect(params.type).toBe('recovery');
  });
});
