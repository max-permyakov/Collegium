import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { referralsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  AVATAR_FRAME_COLORS,
  NICKNAME_COLOR_GROUPS,
  NICKNAME_COLOR_OPTIONS,
  REWARD_AVATAR_FRAME,
  REWARD_NICKNAME_COLOR,
  frameClass,
  hasReward,
  nicknameClass,
  visibleBadges,
} from '../../utils/rewards';
import { ChatBackgroundSettings } from '../../components/chat/ChatBackgroundSettings';
import { AppAppearanceSettings } from '../../components/profile/AppAppearanceSettings';
import { PwaInstallSection } from '../../components/profile/PwaInstallSection';
import { PushNotificationsSection } from '../../components/profile/PushNotificationsSection';
import { FunLoader } from '../../components/ambient/FunLoader';
import { PROFILE } from '../../components/ambient/loadPhrases';
import type { ReferralSummaryDto, SetCosmeticsRequest } from '../../types';

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
        checked ? 'border-emerald-400/60 bg-emerald-500/80' : 'border-dark-border bg-dark-border'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function CosmeticsTab() {
  const queryClient = useQueryClient();
  const { user, refreshUser } = useAuth();

  const summaryQuery = useQuery<ReferralSummaryDto>({
    queryKey: ['referrals', 'me'],
    queryFn: async () => (await referralsApi.getMe()).data,
  });

  const summary = summaryQuery.data;

  const cosmeticsMutation = useMutation({
    mutationFn: (payload: SetCosmeticsRequest) => referralsApi.setCosmetics(payload),
    onSuccess: async (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось сохранить настройки');
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['referrals'] });
      await queryClient.invalidateQueries({ queryKey: ['profile', 'me'] });
      void refreshUser();
    },
    onError: (error) => {
      const e = error as { response?: { data?: { error?: string } } };
      toast.error(e.response?.data?.error || 'Не удалось сохранить настройки');
    },
  });

  const colorMutation = useMutation({
    mutationFn: (color: string | null) => referralsApi.setNicknameColor(color),
    onSuccess: async (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось изменить цвет никнейма');
        return;
      }
      toast.success(response.data.nicknameColor ? 'Цвет никнейма обновлён' : 'Цвет никнейма сброшен');
      await queryClient.invalidateQueries({ queryKey: ['referrals'] });
      await queryClient.invalidateQueries({ queryKey: ['profile', 'me'] });
      void refreshUser();
    },
    onError: (error) => {
      const e = error as { response?: { data?: { error?: string } } };
      toast.error(e.response?.data?.error || 'Не удалось изменить цвет никнейма');
    },
  });

  if (summaryQuery.isLoading) {
    return <FunLoader compact pool={PROFILE} label="Загрузка настроек" />;
  }

  if (summaryQuery.isError || !summary) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-dark-textMuted">
          Не удалось загрузить настройки профиля. Попробуйте обновить страницу.
        </CardContent>
      </Card>
    );
  }

  const ownsColorPalette = hasReward(summary.rewardCodes, REWARD_NICKNAME_COLOR);
  const ownsFrame = hasReward(summary.rewardCodes, REWARD_AVATAR_FRAME);
  const frameColor = summary.avatarFrameColor ?? 'gold';
  const showFrame = summary.showAvatarFrame !== false;
  const showBadges = summary.showBadges !== false;
  const badges = visibleBadges(summary.rewardCodes, showBadges);
  const ownsBadges = summary.rewardCodes.some(
    (code) => code === 'ambassador-badge' || code === 'gold-badge',
  );

  return (
    <div className="space-y-6">
      {/* Цвет никнейма */}
      <Card>
        <CardHeader>
          <CardTitle>Цвет никнейма</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!ownsColorPalette ? (
            <div className="space-y-3">
              <p className="text-sm text-dark-textMuted">
                Купите «Цвет никнейма» в магазине — откроются 20 цветов, включая четыре
                переливающихся.
              </p>
              <div className="flex flex-wrap gap-2 opacity-60" aria-hidden="true">
                {NICKNAME_COLOR_OPTIONS.slice(0, 12).map((option) => (
                  <span
                    key={option.code}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border border-dark-border bg-dark-bg text-xs font-bold ${nicknameClass(option.code)}`}
                  >
                    Aa
                  </span>
                ))}
              </div>
              <div className="flex justify-end">
                <Link to="/profile?tab=referrals" className="btn btn-primary text-sm">
                  Перейти в магазин
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-dark-border bg-dark-bg px-4 py-3">
                <p className="text-xs uppercase tracking-wide text-dark-textMuted">Предпросмотр</p>
                <p
                  className={`mt-1 truncate text-lg font-semibold ${
                    nicknameClass(summary.nicknameColor) || 'text-dark-text'
                  }`}
                >
                  {user?.displayName ?? 'Ваше имя'}
                </p>
              </div>

              {NICKNAME_COLOR_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <p className="text-sm font-medium text-dark-text">{group.title}</p>
                    <p className="text-xs text-dark-textMuted">{group.hint}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.options.map((option) => {
                      const selected = summary.nicknameColor === option.code;
                      return (
                        <button
                          key={option.code}
                          type="button"
                          aria-label={option.title}
                          aria-pressed={selected}
                          title={option.title}
                          onClick={() => colorMutation.mutate(option.code)}
                          className={`flex h-11 w-11 items-center justify-center rounded-full border-2 bg-dark-bg text-xs font-bold transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${nicknameClass(
                            option.code,
                          )} ${selected ? 'border-white scale-110' : 'border-dark-border'}`}
                        >
                          Aa
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <Button
                variant="ghost"
                size="sm"
                disabled={!summary.nicknameColor}
                onClick={() => colorMutation.mutate(null)}
              >
                Сбросить цвет
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* Рамка аватара */}
      <Card>
        <CardHeader>
          <CardTitle>Рамка аватара</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!ownsFrame ? (
            <div className="space-y-2">
              <p className="text-sm text-dark-textMuted">
                Купите «Золотую рамку аватара» в магазине — откроются 12 цветов металла,
                включая RGB-переливание и северное сияние.
              </p>
              <div className="flex justify-end">
                <Link to="/profile?tab=referrals" className="btn btn-primary text-sm">
                  Перейти в магазин
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark-border bg-dark-bg px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-dark-text">
                    {showFrame ? 'Рамка включена' : 'Рамка отключена'}
                  </p>
                  <p className="text-xs text-dark-textMuted">
                    Можно спрятать рамку, не теряя покупку — включите её снова в любой момент.
                  </p>
                </div>
                <Toggle
                  checked={showFrame}
                  label="Показывать рамку аватара"
                  onChange={(value) => cosmeticsMutation.mutate({ showAvatarFrame: value })}
                />
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-dark-border bg-dark-bg px-4 py-3">
                <div className={`avatar-frame ${frameClass(frameColor)} h-12 w-12 shrink-0`} aria-hidden="true">
                  <span className="avatar-frame__spin" />
                  <span className="avatar-frame__inner items-center justify-center bg-dark-card text-sm font-semibold">
                    Aa
                  </span>
                  <span className="avatar-frame__shine" />
                </div>
                <p className="text-xs text-dark-textMuted">
                  Предпросмотр цвета. Изменения сразу видны в профиле и на публичной странице.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {AVATAR_FRAME_COLORS.map((option) => {
                  const selected = frameColor === option.code;
                  return (
                    <button
                      key={option.code}
                      type="button"
                      aria-label={option.title}
                      aria-pressed={selected}
                      title={option.title}
                      disabled={cosmeticsMutation.isPending}
                      onClick={() => cosmeticsMutation.mutate({ avatarFrameColor: option.code })}
                      className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60 ${
                        selected ? 'scale-110 border-white' : 'border-dark-border'
                      }`}
                      style={{ background: option.swatch }}
                    >
                      <span className="sr-only">{option.title}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Значки */}
      <Card>
        <CardHeader>
          <CardTitle>Значки</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!ownsBadges ? (
            <div className="space-y-2">
              <p className="text-sm text-dark-textMuted">
                Купите значок амбассадора или золотой значок в магазине — потом его можно будет
                скрыть или показать здесь в любой момент.
              </p>
              <div className="flex justify-end">
                <Link to="/profile?tab=referrals" className="btn btn-primary text-sm">
                  Перейти в магазин
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark-border bg-dark-bg px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-dark-text">
                    {showBadges ? 'Значки видны' : 'Значки скрыты'}
                  </p>
                  <p className="text-xs text-dark-textMuted">
                    Отключение не отменяет покупку — значки остаются в коллекции.
                  </p>
                </div>
                <Toggle
                  checked={showBadges}
                  label="Показывать значки"
                  onChange={(value) => cosmeticsMutation.mutate({ showBadges: value })}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {badges.length === 0 ? (
                  <p className="text-xs text-dark-textMuted">
                    Сейчас значки скрыты. Включите переключатель, чтобы они снова появились.
                  </p>
                ) : (
                  badges.map((badge) => (
                    <Badge key={badge.code} variant={badge.variant} className={badge.className}>
                      {badge.label}
                    </Badge>
                  ))
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Приложение и уведомления — то же, что открывает шестерёнка в профиле */}
      <Card>
        <CardHeader>
          <CardTitle>Приложение</CardTitle>
        </CardHeader>
        <CardContent>
          <PwaInstallSection />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Уведомления</CardTitle>
        </CardHeader>
        <CardContent>
          <PushNotificationsSection />
        </CardContent>
      </Card>

      {/* Оформление всего приложения */}
      <Card>
        <CardHeader>
          <CardTitle>Оформление всего приложения</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <AppAppearanceSettings />
        </CardContent>
      </Card>

      {/* Фон чата */}
      <Card>
        <CardHeader>
          <CardTitle>Фон чата</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ChatBackgroundSettings />
        </CardContent>
      </Card>

      {ownsFrame && showFrame && (
        <p className="text-center text-xs text-amber-300/80">
          ✨ Рамка «{AVATAR_FRAME_COLORS.find((c) => c.code === frameColor)?.title ?? 'Золото'}»
          уже сияет вокруг вашего аватара.
        </p>
      )}
    </div>
  );
}