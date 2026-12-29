import { useColorScheme as useNativeWindColorScheme } from 'nativewind';
import { useCallback } from 'react';
import { useColorScheme as useSystemColorScheme } from 'react-native';

import { type ThemePreference, useUiStore } from '@/store/ui-store';

import { themes, type ThemeTokens } from './colors';

export interface AppThemeContextValue {
  mode: 'light' | 'dark';
  isDark: boolean;
  theme: ThemeTokens;
  themePreference: ThemePreference;
  changeThemePreference: (preference: ThemePreference) => void;
}

export function useAppTheme(): AppThemeContextValue {
  const systemScheme = useSystemColorScheme();
  const { colorScheme, setColorScheme } = useNativeWindColorScheme();
  const themePreference = useUiStore((state) => state.themePreference);
  const setStorePreference = useUiStore((state) => state.setThemePreference);

  const resolvedFromSystem: 'light' | 'dark' = systemScheme === 'dark' ? 'dark' : 'light';
  const mode: 'light' | 'dark' =
    themePreference === 'system' ? (colorScheme ?? resolvedFromSystem) : themePreference;

  const changeThemePreference = useCallback(
    (preference: ThemePreference) => {
      setStorePreference(preference);
      setColorScheme(preference);
    },
    [setColorScheme, setStorePreference],
  );

  return {
    mode,
    isDark: mode === 'dark',
    theme: themes[mode],
    themePreference,
    changeThemePreference,
  };
}
