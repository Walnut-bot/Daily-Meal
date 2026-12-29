import { create } from 'zustand';

export type ThemePreference = 'system' | 'light' | 'dark';

interface UiState {
  themePreference: ThemePreference;
  isOfflineBannerVisible: boolean;
  setThemePreference: (preference: ThemePreference) => void;
  setOfflineBannerVisible: (visible: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  themePreference: 'system',
  isOfflineBannerVisible: false,
  setThemePreference: (themePreference) => set({ themePreference }),
  setOfflineBannerVisible: (isOfflineBannerVisible) => set({ isOfflineBannerVisible }),
}));
