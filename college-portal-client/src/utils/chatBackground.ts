export interface ChatBackgroundEffectOption {
  code: string;
  title: string;
  description: string;
  /** Emoji used in the effect picker. */
  icon: string;
}

export interface ChatBackgroundTintOption {
  code: string;
  title: string;
  /** Primary colour, hex. Mirrors `ChatBackgroundCatalog.Tints`. */
  primary: string;
  /** Secondary colour used for gradients. */
  secondary: string;
}

/**
 * Animated backgrounds rendered by `ChatBackground`. Codes must match
 * `ChatBackgroundCatalog.Effects` on the server — they are stored in
 * `ApplicationUser.ChatBackgroundEffect`.
 */
export const CHAT_BACKGROUND_EFFECTS: ChatBackgroundEffectOption[] = [
  {
    code: 'matrix',
    title: 'Цифровой дождь',
    description: 'Столбцы символов стекают сверху вниз со шлейфом.',
    icon: '🌧️',
  },
  {
    code: 'stars',
    title: 'Звёздное небо',
    description: 'Ночное небо с мерцающими звёздами и падающими метеорами.',
    icon: '🌠',
  },
  {
    code: 'snow',
    title: 'Снегопад',
    description: 'Мягкие снежинки медленно опускаются и покачиваются.',
    icon: '❄️',
  },
  {
    code: 'bubbles',
    title: 'Пузырьки',
    description: 'Полупрозрачные пузыри поднимаются вверх и лопаются.',
    icon: '🫧',
  },
  {
    code: 'fireflies',
    title: 'Светлячки',
    description: 'Тёплые огоньки блуждают по фону и мерцают.',
    icon: '✨',
  },
  {
    code: 'aurora',
    title: 'Северное сияние',
    description: 'Волны света медленно переливаются за сообщениями.',
    icon: '🌌',
  },
];

/**
 * Tint palettes. `auto` keeps each effect's native colours; every other entry
 * recolours the whole effect. Must match `ChatBackgroundCatalog.Tints`.
 */
export const CHAT_BACKGROUND_TINTS: ChatBackgroundTintOption[] = [
  { code: 'auto', title: 'Как задумано', primary: '#4ade80', secondary: '#bbf7d0' },
  { code: 'emerald', title: 'Изумруд', primary: '#34d399', secondary: '#a7f3d0' },
  { code: 'cyan', title: 'Лазурь', primary: '#22d3ee', secondary: '#bae6fd' },
  { code: 'violet', title: 'Фиалка', primary: '#a78bfa', secondary: '#ddd6fe' },
  { code: 'rose', title: 'Роза', primary: '#fb7185', secondary: '#fecdd3' },
  { code: 'amber', title: 'Янтарь', primary: '#fbbf24', secondary: '#fde68a' },
  { code: 'ice', title: 'Лёд', primary: '#e2e8f0', secondary: '#94a3b8' },
];

export function chatBackgroundEffect(code?: string | null): ChatBackgroundEffectOption | undefined {
  if (!code) return undefined;
  return CHAT_BACKGROUND_EFFECTS.find((effect) => effect.code === code);
}

export function chatBackgroundTint(code?: string | null): ChatBackgroundTintOption | undefined {
  if (!code || code === 'auto') return undefined;
  return CHAT_BACKGROUND_TINTS.find((tint) => tint.code === code);
}

/** Brightness/speed/opacity bounds shared with the server clamp. */
export const CHAT_BACKGROUND_LIMITS = {
  brightness: { min: 20, max: 160 },
  speed: { min: 20, max: 250 },
  opacity: { min: 5, max: 100 },
} as const;
