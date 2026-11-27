import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { referralsApi } from '../../services/api';
import { ChatBackground } from './ChatBackground';
import {
  CHAT_BACKGROUND_EFFECTS,
  CHAT_BACKGROUND_LIMITS,
} from '../../utils/chatBackground';
import { fileToChatBackgroundDataUrl } from '../../utils/image';
import { Button } from '../ui/Button';
import type { ChatBackgroundDto, SetChatBackgroundRequest } from '../../types';

/**
 * Shared chat background controls used in the profile tab and in the chat
 * detail page modal. Fetches its own settings via react-query key
 * {@code ['referrals','chat-background']}.
 */
export function ChatBackgroundSettings() {
  const queryClient = useQueryClient();
  const query = useQuery<ChatBackgroundDto>({
    queryKey: ['referrals', 'chat-background'],
    queryFn: async () => (await referralsApi.getChatBackground()).data,
    staleTime: 30_000,
  });

  const data = query.data;

  // ── mutation ─────────────────────────────────────────────────
  const commit = useMutation({
    mutationFn: (payload: SetChatBackgroundRequest) =>
      referralsApi.setChatBackground(payload),
    onSuccess: async (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось сохранить');
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['referrals', 'chat-background'] });
      // Also invalidate the chat-page query so the live background updates.
      await queryClient.invalidateQueries({ queryKey: ['referrals', 'chat-background-image'] });
    },
    onError: (error) => {
      const e = error as { response?: { data?: { error?: string } } };
      toast.error(e.response?.data?.error || 'Не удалось сохранить');
    },
  });

  const commitValue = (payload: SetChatBackgroundRequest) => commit.mutate(payload);

  // ── image upload ─────────────────────────────────────────────
  const imageUploadingRef = useRef(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleImageFile = async (file: File) => {
    if (imageUploadingRef.current || !file) return;
    imageUploadingRef.current = true;
    try {
      const dataUrl = await fileToChatBackgroundDataUrl(file);
      await commit.mutateAsync({ imageDataUrl: dataUrl });
      toast.success('Фоновое изображение обновлено');
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Не удалось загрузить изображение';
      toast.error(msg);
    } finally {
      imageUploadingRef.current = false;
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const removeImage = async () => {
    try {
      await commit.mutateAsync({ removeImage: true });
      toast.success('Фоновое изображение удалено');
    } catch {
      toast.error('Не удалось удалить изображение');
    }
  };

  const resetAll = () => {
    void commit.mutateAsync({
      effect: null,
      brightness: 100,
      speed: 100,
      opacity: 100,
      removeImage: true,
    });
    toast.success('Настройки сброшены');
  };

  // ── guard: loading / error / not owned ───────────────────────
  if (query.isLoading) {
    return <p className="text-sm text-dark-textMuted py-4 text-center">Загрузка...</p>;
  }

  if (!data) {
    return (
      <p className="text-sm text-dark-textMuted py-4 text-center">
        Не удалось загрузить настройки фона
      </p>
    );
  }

  if (!data.owned) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-dark-textMuted leading-relaxed">
          Фон чата — платная косметика. Купите его в магазине наград за KepkaCoin,
          и вам откроются шесть анимированных эффектов, настройка яркости,
          скорости и прозрачности, а также возможность загрузить своё изображение.
        </p>
        <Link
          to="/profile?tab=referrals"
          className="btn btn-primary inline-flex items-center gap-1"
        >
          Перейти в магазин
        </Link>
      </div>
    );
  }

  // ── helpers ──────────────────────────────────────────────────
  const imageUrl = data.hasImage
    ? referralsApi.chatBackgroundImageUrl(data.imageUpdatedAt)
    : null;

  return (
    <div className="space-y-4">
      {/* ── preview ────────────────────────────────────────── */}
      <div className="relative h-44 overflow-hidden rounded-2xl border border-dark-border bg-dark-bg">
        <ChatBackground
          effect={data.effect}
          brightness={data.brightness}
          speed={data.speed}
          opacity={data.opacity}
          imageUrl={imageUrl}
        />
        <div className="pointer-events-none relative flex h-full flex-col items-start justify-end gap-1.5 p-3">
          <span className="self-start rounded-2xl bg-dark-card/90 px-3 py-1.5 text-xs max-w-[60%]">
            Привет! Как дела?
          </span>
          <span className="self-end rounded-2xl bg-primary-500/90 px-3 py-1.5 text-xs text-white max-w-[60%]">
            Отлично, фон просто космос ✨
          </span>
        </div>
      </div>

      {/* ── effect grid ────────────────────────────────────── */}
      <p className="text-xs font-medium text-dark-textMuted tracking-wide">Эффекты</p>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={data.effect === null || data.effect === undefined}
          onClick={() => commitValue({ effect: null })}
          className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
            data.effect === null || data.effect === undefined
              ? 'border-dark-text bg-dark-card text-dark-text font-semibold'
              : 'border-dark-border bg-dark-bg text-dark-textMuted'
          }`}
        >
          <span className="text-lg block">🚫</span>
          <span>Без эффекта</span>
        </button>
        {CHAT_BACKGROUND_EFFECTS.map((option) => {
          const selected = data.effect === option.code;
          return (
            <button
              key={option.code}
              type="button"
              aria-label={option.title}
              aria-pressed={selected}
              title={option.description}
              onClick={() => commitValue({ effect: option.code })}
              className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-2 text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                selected
                  ? 'ring-2 ring-primary-500 border-dark-text bg-primary-500/15 text-dark-text font-semibold scale-105'
                  : 'border-dark-border bg-dark-bg text-dark-textMuted hover:border-amber-300/40 hover:scale-105'
              }`}
            >
              <span className="block text-lg font-mono">
                {option.code === 'matrix' ? '🌧️'
                : option.code === 'stars' ? '✨'
                : option.code === 'snow' ? '❄️'
                : option.code === 'bubbles' ? '🫧'
                : option.code === 'fireflies' ? '🪲'
                : '🌌'}
              </span>
              <span>{option.title}</span>
            </button>
          );
        })}
      </div>

      {/* ── sliders ────────────────────────────────────────── */}
      <p className="text-xs font-medium text-dark-textMuted tracking-wide">
        Настройки
      </p>
      <div className="space-y-2">
        {rangeInput({
          label: "Яркость",
          initial: data.brightness,
          min: CHAT_BACKGROUND_LIMITS.brightness.min,
          max: CHAT_BACKGROUND_LIMITS.brightness.max,
          onCommit: (v) => commitValue({ brightness: v }),
        })}
        {rangeInput({
          label: "Скорость",
          initial: data.speed,
          min: CHAT_BACKGROUND_LIMITS.speed.min,
          max: CHAT_BACKGROUND_LIMITS.speed.max,
          onCommit: (v) => commitValue({ speed: v }),
        })}
        {rangeInput({
          label: "Прозрачность",
          initial: data.opacity,
          min: CHAT_BACKGROUND_LIMITS.opacity.min,
          max: CHAT_BACKGROUND_LIMITS.opacity.max,
          onCommit: (v) => commitValue({ opacity: v }),
        })}
      </div>

      {/* ── custom image ───────────────────────────────────── */}
      <p className="text-xs font-medium text-dark-textMuted tracking-wide">
        Своё изображение
      </p>
      <div className="flex items-center gap-3">
        <label
          className="btn btn-ghost inline-flex items-center gap-1 cursor-pointer text-sm"
        >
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
          {data.hasImage ? 'Заменить' : 'Выбрать файл'}
        </label>
        {data.hasImage && (
          <Button variant="ghost" size="sm" onClick={removeImage}>
            Удалить
          </Button>
        )}
      </div>
      <p className="text-xs text-dark-textMuted">
        Фото размером до 1600&thinsp;px на большей стороне,
        сжато до ~250&thinsp;КБ.
      </p>

      {/* ── reset ──────────────────────────────────────────── */}
      <div className="flex justify-end mt-2">
        <Button variant="ghost" size="sm" onClick={resetAll}>
          Сбросить все настройки
        </Button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
//  Local: range slider component with local state for instant response
// ═══════════════════════════════════════════════════════════════════

interface RangeInputProps {
  label: string;
  /** Initial value from the server (used until the user touches the thumb). */
  initial: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}

function rangeInput({ label, initial, min, max, onCommit }: RangeInputProps) {
  const [val, setVal] = useState(initial);
  useEffect(() => setVal(initial), [initial]);

  const commit = () => {
    if (val !== initial) onCommit(val);
  };

  return (
    <label className="flex items-center gap-2 text-xs text-dark-textMuted">
      <span className="min-w-12 shrink-0 font-medium text-dark-text">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={val}
        onChange={(e) => setVal(Number(e.target.value))}
        onPointerUp={commit}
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
        onTouchEnd={commit}
        className="w-full flex-1 accent-primary-500"
        aria-label={label}
      />
      <span className="w-8 text-right font-mono shrink-0">{val}%</span>
    </label>
  );
}