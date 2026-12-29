import { z } from 'zod';

const emailFieldSchema = z
  .string()
  .trim()
  .min(1, "L'adresse e-mail est obligatoire.")
  .email('Veuillez saisir une adresse e-mail valide.');

export const signInSchema = z.object({
  email: emailFieldSchema,
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.'),
});

export type SignInFormValues = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Le nom d’affichage doit contenir au moins 2 caractères.')
      .max(100, 'Le nom d’affichage ne peut pas dépasser 100 caractères.'),
    email: emailFieldSchema,
    password: z
      .string()
      .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
      .max(128, 'Le mot de passe est trop long.'),
    confirmPassword: z.string().min(1, 'Veuillez confirmer votre mot de passe.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Les deux mots de passe ne correspondent pas.',
    path: ['confirmPassword'],
  });

export type SignUpFormValues = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({
  email: emailFieldSchema,
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères.')
      .max(128, 'Le mot de passe est trop long.'),
    confirmPassword: z.string().min(1, 'Veuillez confirmer votre nouveau mot de passe.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Les deux mots de passe ne correspondent pas.',
    path: ['confirmPassword'],
  });

export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Le nom d’affichage doit contenir au moins 2 caractères.')
    .max(100, 'Le nom d’affichage ne peut pas dépasser 100 caractères.'),
});

export type UpdateProfileFormValues = z.infer<typeof updateProfileSchema>;

export const deleteAccountConfirmationSchema = z.object({
  confirmationText: z.string().refine((val) => val.trim() === 'SUPPRIMER', {
    message: 'Veuillez saisir exactement SUPPRIMER en majuscules pour confirmer.',
  }),
});

export type DeleteAccountConfirmationValues = z.infer<typeof deleteAccountConfirmationSchema>;
