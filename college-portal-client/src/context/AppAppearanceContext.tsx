import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useMutationState, useQuery } from '@tanstack/react-query';
import { referralsApi } from '../services/api';
import { useAuth } from './AuthContext';
import {
  APPEARANCE_MUTATION_KEY,
  APPEARANCE_QUERY_KEY,
  CUSTOM_GRADIENT_THEME,
  DEFAULT_APP_THEME,
  DEFAULT_GRADIENT_END,
  DEFAULT_GRADIENT_START,
  normalizeHexColor,
} from '../utils/appTheme';
import type { AppAppearanceDto, SetAppAppearanceRequest } from '../types';

type GradientField = 'gradientStart' | 'gradientEnd';

interface AppAppearanceContextValue {
  appearance: AppAppearanceDto | null;
  owned: boolean;
  theme: string;
  backgroundImageUrl: string | null;
  backgroundBlur: number;
  backgroundOpacity: number;
  gradientStart: string;
  gradientEnd: string;
  previewGradient: (field: GradientField, color: string | null) => void;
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
    queryKey: APPEARANCE_QUERY_KEY,
    queryFn: async () => (await referralsApi.getAppAppearance()).data,
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });

  const pendingChanges = useMutationState({
    filters: { mutationKey: APPEARANCE_MUTATION_KEY, exact: true, status: 'pending' },
    select: (mutation) => mutation.state.variables as SetAppAppearanceRequest,
  });
  const pending: SetAppAppearanceRequest = Object.assign({}, ...pendingChanges);
  const [gradientPreview, setGradientPreview] = useState<Partial<Record<GradientField, string | null>>>({});
  const data = query.data;
  const owned = isAuthenticated && data?.owned === true;
  const theme = owned ? pending.theme ?? data?.theme ?? DEFAULT_APP_THEME : DEFAULT_APP_THEME;
  const backgroundBlur = pending.backgroundBlur ?? data?.backgroundBlur ?? 18;
  const backgroundOpacity = pending.backgroundOpacity ?? data?.backgroundOpacity ?? 100;
  const backgroundImageUrl =
    owned && data?.hasBackgroundImage
      ? referralsApi.appBackgroundImageUrl(data.backgroundImageUpdatedAt)
      : null;
  const gradientStart = gradientPreview.gradientStart ?? pending.gradientStart
    ?? normalizeHexColor(data?.gradientStart) ?? DEFAULT_GRADIENT_START;
  const gradientEnd = gradientPreview.gradientEnd ?? pending.gradientEnd
    ?? normalizeHexColor(data?.gradientEnd) ?? DEFAULT_GRADIENT_END;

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
        previewGradient: (field, color) => setGradientPreview((previous) =>
          (previous[field] ?? null) === color ? previous : { ...previous, [field]: color },
        ),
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
