export interface ChatBackgroundEffectOption {
  code: string;
  title: string;
  description: string;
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
    description: 'Столбцы символов стекают сверху вниз.',
  },
  {
    code: 'stars',
    title: 'Падающие звёзды',
    description: 'Редкие звёзды прочерчивают ночное небо.',
  },
  {
    code: 'snow',
    title: 'Снегопад',
    description: 'Мягкие снежинки медленно опускаются.',
  },
  {
    code: 'bubbles',
    title: 'Пузырьки',
    description: 'Полупрозрачные пузыри поднимаются вверх.',
  },
  {
    code: 'fireflies',
    title: 'Светлячки',
    description: 'Тёплые огоньки блуждают по фону.',
  },
  {
    code: 'aurora',
    title: 'Северное сияние',
    description: 'Волны света переливаются за сообщениями.',
  },
];

export function chatBackgroundEffect(code?: string | null): ChatBackgroundEffectOption | undefined {
  if (!code) return undefined;
  return CHAT_BACKGROUND_EFFECTS.find((effect) => effect.code === code);
}

/** Brightness/speed/opacity bounds shared with the server clamp. */
export const CHAT_BACKGROUND_LIMITS = {
  brightness: { min: 20, max: 160 },
  speed: { min: 20, max: 250 },
  opacity: { min: 5, max: 100 },
} as const;
