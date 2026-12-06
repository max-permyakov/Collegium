export interface AppThemeOption {
  code: string;
  title: string;
  description: string;
  /** Emoji shown in the theme picker. */
  icon: string;
  /** CSS gradient used for the picker thumbnail. */
  swatch: string;
}

/**
 * Full-site themes unlocked by the "app-theme" shop item. Codes must match
 * `AppThemeCatalog.Themes` on the server — they are stored in
 * `ApplicationUser.AppTheme`, and the CSS lives in `index.css` under
 * `html[data-app-theme="..."]`.
 */
export const APP_THEMES: AppThemeOption[] = [
  {
    code: 'default',
    title: 'Тёмная',
    description: 'Привычный портал: глубокий синий фон и голубые акценты.',
    icon: '🌙',
    swatch: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0ea5e9 100%)',
  },
  {
    code: 'hacker',
    title: 'Хакерская',
    description: 'Терминальная зелёная тема с моноширинным шрифтом и сеткой.',
    icon: '🧑‍💻',
    swatch: 'linear-gradient(135deg, #030a04 0%, #0b2010 55%, #12b76a 100%)',
  },
  {
    code: 'space',
    title: 'Космическая',
    description: 'Тёмное звёздное небо с индиго-акцентами.',
    icon: '🌌',
    swatch: 'linear-gradient(135deg, #05060f 0%, #131a3a 55%, #818cf8 100%)',
  },
  {
    code: 'vscode',
    title: 'VS Code',
    description: 'Спокойная тема редактора: серые панели и синий акцент.',
    icon: '🖥️',
    swatch: 'linear-gradient(135deg, #1e1e1e 0%, #252526 55%, #007acc 100%)',
  },
  {
    code: 'math',
    title: 'Математическая',
    description: 'Тёмная доска в клетку, серифный шрифт и изумрудные акценты.',
    icon: '📐',
    swatch: 'linear-gradient(135deg, #0a1017 0%, #111a24 55%, #10b981 100%)',
  },
  {
    code: 'light',
    title: 'Светлая',
    description: 'Светлое оформление для дневной работы и чтения.',
    icon: '☀️',
    swatch: 'linear-gradient(135deg, #f4f7fb 0%, #ffffff 55%, #3b82f6 100%)',
  },
  {
    code: 'gradient',
    title: 'Градиент',
    description: 'Живой переливающийся градиент из розовых и фиолетовых оттенков.',
    icon: '🌈',
    swatch: 'linear-gradient(135deg, #140a24 0%, #3b1a63 45%, #ec4899 100%)',
  },
  {
    code: 'custom-gradient',
    title: 'Свой градиент',
    description: 'Тот же живой градиент, но цвета выбираете вы сами.',
    icon: '🎛️',
    swatch: 'linear-gradient(135deg, #140a24 0%, #3b1a63 45%, #ec4899 100%)',
  },
];

export const DEFAULT_APP_THEME = 'default';
export const CUSTOM_GRADIENT_THEME = 'custom-gradient';
export const DEFAULT_GRADIENT_START = '#ec4899';
export const DEFAULT_GRADIENT_END = '#8b5cf6';
export const APPEARANCE_QUERY_KEY = ['referrals', 'appearance'] as const;
export const APPEARANCE_MUTATION_KEY = ['save-app-appearance'] as const;

export function appThemeOption(code?: string | null): AppThemeOption {
  return APP_THEMES.find((theme) => theme.code === code) ?? APP_THEMES[0];
}

/**
 * Mirrors `AppThemeCatalog.TryNormalizeHexColor`: only `#rrggbb` is accepted,
 * because the value is injected into a CSS custom property.
 */
export function normalizeHexColor(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : null;
}
