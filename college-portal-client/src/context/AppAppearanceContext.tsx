import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { referralsApi } from '../services/api';
import { useAuth } from './AuthContext';
import {
  CUSTOM_GRADIENT_THEME,
  DEFAULT_APP_THEME,
  DEFAULT_GRADIENT_END,
  DEFAULT_GRADIENT_START,
  normalizeHexColor,
} from '../utils/appTheme';
import type { AppAppearanceDto } from '../types';

interface AppAppearanceContextValue {
  appearance: AppAppearanceDto | null;
  owned: boolean;
  theme: string;
  backgroundImageUrl: string | null;
  backgroundBlur: number;
  backgroundOpacity: number;
  gradientStart: string;
  gradientEnd: string;
}

const AppAppearanceContext = createContext<AppAppearanceContextValue | undefined>(undefined);

/**
 * Loads the signed-in user's full-site appearance once and applies it to the
 * document: the theme becomes `data-app-theme` on <html> (all CSS variables
 * switch in index.css) and the custom background image is rendered behind the
 * whole app with the user's blur/opacity settings.
 */
export function AppAppearanceProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();

  const query = useQuery<AppAppearanceDto>({
    queryKey: ['referrals', 'appearance'],
    queryFn: async () => (await referralsApi.getAppAppearance()).data,
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });

  const data = query.data;
  const owned = data?.owned === true;
  const theme = owned ? data?.theme ?? DEFAULT_APP_THEME : DEFAULT_APP_THEME;
  const backgroundBlur = data?.backgroundBlur ?? 18;
  const backgroundOpacity = data?.backgroundOpacity ?? 100;
  const backgroundImageUrl =
    owned && data?.hasBackgroundImage
      ? referralsApi.appBackgroundImageUrl(data.backgroundImageUpdatedAt)
      : null;
  const gradientStart =
    normalizeHexColor(data?.gradientStart) ?? DEFAULT_GRADIENT_START;
  const gradientEnd = normalizeHexColor(data?.gradientEnd) ?? DEFAULT_GRADIENT_END;

  useEffect(() => {
    const root = document.documentElement;

    if (theme === DEFAULT_APP_THEME) {
      root.removeAttribute('data-app-theme');
    } else {
      root.setAttribute('data-app-theme', theme);
    }

    if (theme === CUSTOM_GRADIENT_THEME) {
      root.style.setProperty('--app-gradient-start', gradientStart);
      root.style.setProperty('--app-gradient-end', gradientEnd);
    } else {
      root.style.removeProperty('--app-gradient-start');
      root.style.removeProperty('--app-gradient-end');
    }

    if (backgroundImageUrl) {
      root.setAttribute('data-app-bg', 'true');
    } else {
      root.removeAttribute('data-app-bg');
    }

    return () => {
      root.removeAttribute('data-app-theme');
      root.removeAttribute('data-app-bg');
      root.style.removeProperty('--app-gradient-start');
      root.style.removeProperty('--app-gradient-end');
    };
  }, [theme, backgroundImageUrl, gradientStart, gradientEnd]);

  return (
    <AppAppearanceContext.Provider
      value={{
        appearance: data ?? null,
        owned,
        theme,
        backgroundImageUrl,
        backgroundBlur,
        backgroundOpacity,
        gradientStart,
        gradientEnd,
      }}
    >
      {backgroundImageUrl && (
        <>
          <div
            aria-hidden="true"
            className="app-background-image"
            style={{
              backgroundImage: `url("${backgroundImageUrl}")`,
              filter: `blur(${backgroundBlur}px)`,
              opacity: backgroundOpacity / 100,
            }}
          />
          <div aria-hidden="true" className="app-background-scrim" />
        </>
      )}
      {children}
    </AppAppearanceContext.Provider>
  );
}

export function useAppAppearance() {
  const context = useContext(AppAppearanceContext);
  if (context === undefined) {
    throw new Error('useAppAppearance must be used within an AppAppearanceProvider');
  }
  return context;
}
