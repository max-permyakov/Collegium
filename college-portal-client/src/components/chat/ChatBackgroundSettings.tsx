import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { referralsApi } from '../../services/api';
import { ChatBackground } from './ChatBackground';
import {
  CHAT_BACKGROUND_EFFECTS,
  CHAT_BACKGROUND_LIMITS,
  CHAT_BACKGROUND_TINTS,
} from '../../utils/chatBackground';
import { fileToChatBackgroundDataUrl } from '../../utils/image';
import { Button } from '../ui/Button';
import type { ChatBackgroundDto, SetChatBackgroundRequest } from '../../types';

/**
 * Shared chat background controls used in the profile settings tab and in the
 * chat detail page modal. Owns its query key `['referrals','chat-background']`.
 *
 * All hooks run unconditionally on every render: an early return (loading,
 * error, not owned) must never change the hook order, otherwise React throws
 * "Rendered more hooks than during the previous render" the moment the data
 * arrives. Slider state therefore lives in the `RangeInput` child component.
 */
export function ChatBackgroundSettings() {
  const queryClient = useQueryClient();

  const query = useQuery<ChatBackgroundDto>({
    queryKey: ['referrals', 'chat-background'],
    queryFn: async () => (await referralsApi.getChatBackground()).data,
    staleTime: 30_000,
  });

  const data = query.data;

  // Optimistic mirror so the preview reacts before the round-trip finishes.
  const [preview, setPreview] = useState<{
    effect?: string | null;
    tint?: string | null;
    brightness?: number;
    speed?: number;
    opacity?: number;
  }>({});

  const commit = useMutation({
    mutationFn: (payload: SetChatBackgroundRequest) =>
      referralsApi.setChatBackground(payload),
    onSuccess: async (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось сохранить');
        setPreview({});
        return;
      }
      // Refetch first: clearing the optimistic mirror before fresh data lands
      // would make the controls jump back to the old value for one frame.
      await queryClient.invalidateQueries({ queryKey: ['referrals', 'chat-background'] });
      await queryClient.invalidateQueries({ queryKey: ['profile', 'me'] });
      setPreview({});
    },
    onError: (error) => {
      setPreview({});
      const e = error as { response?: { data?: { error?: string } } };
      toast.error(e.response?.data?.error || 'Не удалось сохранить');
    },
  });

  const [uploading, setUploading] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleImageFile = async (file: File) => {
    if (uploading || !file) return;
    setUploading(true);
    try {
      const dataUrl = await fileToChatBackgroundDataUrl(file);
      await commit.mutateAsync({ imageDataUrl: dataUrl });
      toast.success('Фоновое изображение обновлено');
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Не удалось загрузить изображение';
      toast.error(msg);
    } finally {
      setUploading(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const removeImage = () => {
    commit.mutate({ removeImage: true });
  };

  const resetAll = () => {
    setPreview({ effect: null, tint: null, brightness: 100, speed: 100, opacity: 100 });
    // `null` для сервера означает «не менять» — сброс эффекта передаётся как
    // `"none"`, а сброс цвета как `"auto"`.
    commit.mutate({
      effect: 'none',
      tint: 'auto',
      brightness: 100,
      speed: 100,
      opacity: 100,
      removeImage: true,
    });
  };

  // ── guards (after every hook) ────────────────────────────────
  if (query.isLoading) {
    return <p className="py-4 text-center text-sm text-dark-textMuted">Загрузка...</p>;
  }

  if (!data) {
    return (
      <p className="py-4 text-center text-sm text-dark-textMuted">
        Не удалось загрузить настройки фона
      </p>
    );
  }

  if (!data.owned) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-dark-textMuted">
          Фон чата — платная косметика. Купите его в магазине наград за KepkaCoin, и вам
          откроются шесть анимированных эффектов, палитра цветов, настройка яркости,
          скорости и прозрачности, а также возможность загрузить своё изображение.
        </p>
        <Link to="/profile?tab=referrals" className="btn btn-primary inline-flex items-center gap-1">
          Перейти в магазин
        </Link>
      </div>
    );
  }

  const effect = preview.effect !== undefined ? preview.effect : data.effect;
  const tint = preview.tint !== undefined ? preview.tint : data.tint ?? 'auto';
  const brightness = preview.brightness ?? data.brightness;
  const speed = preview.speed ?? data.speed;
  const opacity = preview.opacity ?? data.opacity;

  const imageUrl = data.hasImage
    ? referralsApi.chatBackgroundImageUrl(data.imageUpdatedAt)
    : null;

  const pickEffect = (code: string | null) => {
    setPreview((prev) => ({ ...prev, effect: code }));
    // Сервер понимает `null` как «поле не передано», поэтому очистка эффекта
    // идёт явной строкой `"none"`.
    commit.mutate({ effect: code ?? 'none' });
  };

  const pickTint = (code: string) => {
    setPreview((prev) => ({ ...prev, tint: code }));
    commit.mutate({ tint: code });
  };

  const isOff = effect === null || effect === undefined;

  return (
    <div className="space-y-4">
      {/* ── preview ────────────────────────────────────────── */}
      <div className="relative h-44 overflow-hidden rounded-2xl border border-dark-border bg-dark-bg">
        <ChatBackground
          effect={effect}
          tint={tint}
          brightness={brightness}
          speed={speed}
          opacity={opacity}
          imageUrl={imageUrl}
        />
        <div className="pointer-events-none relative flex h-full flex-col items-start justify-end gap-1.5 p-3">
          <span className="max-w-[60%] self-start rounded-2xl bg-dark-card/90 px-3 py-1.5 text-xs">
            Привет! Как дела?
          </span>
          <span className="max-w-[60%] self-end rounded-2xl bg-primary-500/90 px-3 py-1.5 text-xs text-white">
            Отлично, фон просто космос ✨
          </span>
        </div>
      </div>

      {/* ── effects ────────────────────────────────────────── */}
      <p className="text-xs font-medium tracking-wide text-dark-textMuted">Эффекты</p>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        <button
          type="button"
          aria-pressed={isOff}
          onClick={() => pickEffect(null)}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
            isOff
              ? 'border-dark-text bg-dark-card font-semibold text-dark-text'
              : 'border-dark-border bg-dark-bg text-dark-textMuted hover:border-amber-300/40'
          }`}
        >
          <span className="block text-lg" aria-hidden="true">
            🚫
          </span>
          <span>Без эффекта</span>
        </button>
        {CHAT_BACKGROUND_EFFECTS.map((option) => {
          const selected = effect === option.code;
          return (
            <button
              key={option.code}
              type="button"
              aria-label={option.title}
              aria-pressed={selected}
              title={option.description}
              onClick={() => pickEffect(option.code)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                selected
                  ? 'border-dark-text bg-primary-500/15 font-semibold text-dark-text ring-2 ring-primary-500'
                  : 'border-dark-border bg-dark-bg text-dark-textMuted hover:border-amber-300/40'
              }`}
            >
              <span className="block text-lg" aria-hidden="true">
                {option.icon}
              </span>
              <span className="text-center leading-tight">{option.title}</span>
            </button>
          );
        })}
      </div>

      {/* ── tint ───────────────────────────────────────────── */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium tracking-wide text-dark-textMuted">Цвет</p>
        <div className="flex flex-wrap gap-2">
          {CHAT_BACKGROUND_TINTS.map((option) => {
            const selected = tint === option.code;
            return (
              <button
                key={option.code}
                type="button"
                aria-label={option.title}
                aria-pressed={selected}
                title={option.title}
                disabled={isOff}
                onClick={() => pickTint(option.code)}
                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selected ? 'scale-110 border-white' : 'border-dark-border'
                }`}
                style={{
                  // `auto` shows a blend of the native palettes so it reads as
                  // "each effect in its own colour" rather than one flat swatch.
                  background:
                    option.code === 'auto'
                      ? 'conic-gradient(from 0deg, #22c55e, #38bdf8, #a78bfa, #fbbf24, #e2e8f0, #22c55e)'
                      : `linear-gradient(135deg, ${option.primary}, ${option.secondary})`,
                }}
              >
                <span className="sr-only">{option.title}</span>
              </button>
            );
          })}
        </div>
        {isOff && (
          <p className="text-xs text-dark-textMuted">
            Выберите эффект, чтобы менять его цвет.
          </p>
        )}
      </div>

      {/* ── sliders ────────────────────────────────────────── */}
      <p className="text-xs font-medium tracking-wide text-dark-textMuted">Настройки</p>
      <div className="space-y-2">
        <RangeInput
          label="Яркость"
          value={brightness}
          confirmed={data.brightness}
          min={CHAT_BACKGROUND_LIMITS.brightness.min}
          max={CHAT_BACKGROUND_LIMITS.brightness.max}
          onPreview={(value) => setPreview((prev) => ({ ...prev, brightness: value }))}
          onCommit={(value) => commit.mutate({ brightness: value })}
        />
        <RangeInput
          label="Скорость"
          value={speed}
          confirmed={data.speed}
          min={CHAT_BACKGROUND_LIMITS.speed.min}
          max={CHAT_BACKGROUND_LIMITS.speed.max}
          onPreview={(value) => setPreview((prev) => ({ ...prev, speed: value }))}
          onCommit={(value) => commit.mutate({ speed: value })}
        />
        <RangeInput
          label="Прозрачность"
          value={opacity}
          confirmed={data.opacity}
          min={CHAT_BACKGROUND_LIMITS.opacity.min}
          max={CHAT_BACKGROUND_LIMITS.opacity.max}
          onPreview={(value) => setPreview((prev) => ({ ...prev, opacity: value }))}
          onCommit={(value) => commit.mutate({ opacity: value })}
        />
      </div>

      {/* ── custom image ───────────────────────────────────── */}
      <p className="text-xs font-medium tracking-wide text-dark-textMuted">Своё изображение</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="btn btn-ghost inline-flex cursor-pointer items-center gap-1 text-sm">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImageFile(file);
            }}
          />
          {uploading ? 'Загрузка...' : data.hasImage ? 'Заменить' : 'Выбрать файл'}
        </label>
        {data.hasImage && (
          <Button variant="ghost" size="sm" onClick={removeImage} disabled={commit.isPending}>
            Удалить
          </Button>
        )}
      </div>
      <p className="text-xs text-dark-textMuted">
        JPEG, PNG или WebP. Фото сжимается до 1600&thinsp;px по большей стороне.
      </p>

      {/* ── reset ──────────────────────────────────────────── */}
      <div className="mt-2 flex justify-end">
        <Button variant="ghost" size="sm" onClick={resetAll} disabled={commit.isPending}>
          Сбросить все настройки
        </Button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
//  Range slider: local state for instant drag, commit on release
// ═══════════════════════════════════════════════════════════════════

interface RangeInputProps {
  label: string;
  /** Live value shown by the control (server value or optimistic preview). */
  value: number;
  /** Last value the server confirmed; commits only when the user differs. */
  confirmed: number;
  min: number;
  max: number;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}

function RangeInput({
  label,
  value,
  confirmed,
  min,
  max,
  onPreview,
  onCommit,
}: RangeInputProps) {
  const [localValue, setLocalValue] = useState(value);
  // Value waiting to be persisted on release; null means "nothing to commit".
  const pendingRef = useRef<number | null>(null);

  useEffect(() => {
    if (pendingRef.current === null) setLocalValue(value);
  }, [value]);

  const handleChange = (next: number) => {
    setLocalValue(next);
    pendingRef.current = next;
    onPreview(next);
  };

  const commit = () => {
    const next = pendingRef.current;
    pendingRef.current = null;
    if (next === null || next === confirmed) return;
    onCommit(next);
  };

  return (
    <label className="flex items-center gap-2 text-xs text-dark-textMuted">
      <span className="min-w-12 shrink-0 font-medium text-dark-text">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={localValue}
        onChange={(e) => handleChange(Number(e.target.value))}
        onPointerUp={commit}
        onPointerCancel={commit}
        onTouchEnd={commit}
        onKeyUp={(e) => {
          if (
            [
              'ArrowLeft',
              'ArrowRight',
              'ArrowUp',
              'ArrowDown',
              'Home',
              'End',
              'PageUp',
              'PageDown',
            ].includes(e.key)
          ) {
            commit();
          }
        }}
        onBlur={commit}
        className="w-full flex-1 accent-primary-500"
        aria-label={label}
      />
      <span className="w-9 shrink-0 text-right font-mono">{localValue}%</span>
    </label>
  );
}
