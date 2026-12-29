export const palette = {
  greenPrimary: '#16A34A',
  greenDark: '#15803D',
  greenLight: '#DCFCE7',
  white: '#FFFFFF',
  gray50: '#F9FAFB',
  gray100: '#F3F4F6',
  gray200: '#E5E7EB',
  gray400: '#9CA3AF',
  gray600: '#4B5563',
  gray800: '#1F2937',
  gray900: '#111827',
  orangeAccent: '#F97316',
  orangeLight: '#FFEDD5',
  redError: '#DC2626',
  redLight: '#FEE2E2',
} as const;

export interface ThemeTokens {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  primary: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
}

export const themes: Record<'light' | 'dark', ThemeTokens> = {
  light: {
    background: palette.gray50,
    surface: palette.white,
    surfaceMuted: palette.gray100,
    border: palette.gray200,
    textPrimary: palette.gray800,
    textSecondary: palette.gray600,
    primary: palette.greenPrimary,
    primarySoft: palette.greenLight,
    accent: palette.orangeAccent,
    accentSoft: palette.orangeLight,
    danger: palette.redError,
    dangerSoft: palette.redLight,
  },
  dark: {
    background: palette.gray900,
    surface: palette.gray800,
    surfaceMuted: '#374151',
    border: '#374151',
    textPrimary: palette.white,
    textSecondary: palette.gray400,
    primary: '#22C55E',
    primarySoft: '#14532D',
    accent: palette.orangeAccent,
    accentSoft: '#7C2D12',
    danger: '#EF4444',
    dangerSoft: '#7F1D1D',
  },
};

export const colors = palette;
