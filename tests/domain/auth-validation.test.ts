import { describe, expect, it } from 'vitest';

import {
  deleteAccountConfirmationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  updateProfileSchema,
} from '@/lib/validation/auth.schema';

describe('auth Zod validation schemas', () => {
  it('validates sign-in email and minimum 8-char password', () => {
    expect(
      signInSchema.safeParse({ email: '  alice@example.fr ', password: 'password123' }).success,
    ).toBe(true);

    expect(signInSchema.safeParse({ email: 'not-an-email', password: 'password123' }).success).toBe(
      false,
    );
    expect(signInSchema.safeParse({ email: 'alice@example.fr', password: 'short' }).success).toBe(
      false,
    );
  });

  it('enforces password confirmation match and displayName bounds on sign-up', () => {
    expect(
      signUpSchema.safeParse({
        displayName: 'Camille',
        email: 'camille@example.fr',
        password: 'SuperSecretPassword1!',
        confirmPassword: 'SuperSecretPassword1!',
      }).success,
    ).toBe(true);

    expect(
      signUpSchema.safeParse({
        displayName: 'Camille',
        email: 'camille@example.fr',
        password: 'SuperSecretPassword1!',
        confirmPassword: 'DifferentPassword1!',
      }).success,
    ).toBe(false);
  });

  it('validates forgot-password and reset-password schemas', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'bob@example.com' }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: '' }).success).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: 'NewStrongPassword1!',
        confirmPassword: 'NewStrongPassword1!',
      }).success,
    ).toBe(true);

    expect(
      resetPasswordSchema.safeParse({
        password: 'NewStrongPassword1!',
        confirmPassword: 'MismatchPassword!',
      }).success,
    ).toBe(false);
  });

  it('validates profile update and exact SUPPRIMER account deletion confirmation', () => {
    expect(updateProfileSchema.safeParse({ displayName: 'Camille Martin' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ displayName: 'C' }).success).toBe(false);

    expect(
      deleteAccountConfirmationSchema.safeParse({ confirmationText: 'SUPPRIMER' }).success,
    ).toBe(true);
    expect(
      deleteAccountConfirmationSchema.safeParse({ confirmationText: 'supprimer' }).success,
    ).toBe(false);
  });
});
