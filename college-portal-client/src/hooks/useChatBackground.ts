import { useQuery } from '@tanstack/react-query';
import { referralsApi } from '../services/api';
import type { ChatBackgroundDto } from '../types';

interface UseChatBackgroundOptions {
  /** Позволяет не запрашивать настройки, пока пользователь не загружен. */
  enabled?: boolean;
}

/**
 * Персональный фон чата. Один и тот же запрос используют и личные чаты, и
 * кружки, поэтому ключ кеша общий: переключение между ними не вызывает
 * повторную загрузку настроек.
 *
 * `active` истинно только когда настройки уже загружены и косметика куплена —
 * вызывающей стороне не нужно проверять `owned` самостоятельно.
 */
export function useChatBackground({ enabled = true }: UseChatBackgroundOptions = {}) {
  const query = useQuery<ChatBackgroundDto>({
    queryKey: ['referrals', 'chat-background'],
    queryFn: async () => (await referralsApi.getChatBackground()).data,
    enabled,
    staleTime: 60_000,
  });

  const data = query.data;
  const active = Boolean(data?.owned);

  return {
    data,
    /** Настройки загружены и косметика куплена. */
    active,
    imageUrl:
      active && data?.hasImage
        ? referralsApi.chatBackgroundImageUrl(data.imageUpdatedAt)
        : null,
  };
}
