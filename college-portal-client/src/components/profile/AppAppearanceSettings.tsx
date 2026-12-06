import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAppAppearance } from '../../context/AppAppearanceContext';
import { referralsApi } from '../../services/api';
import {
  APPEARANCE_MUTATION_KEY,
  APPEARANCE_QUERY_KEY,
  APP_THEMES,
  appThemeOption,
  CUSTOM_GRADIENT_THEME,
  DEFAULT_APP_THEME,
  DEFAULT_GRADIENT_END,
  DEFAULT_GRADIENT_START,
  normalizeHexColor,
} from '../../utils/appTheme';
import { fileToAppBackgroundDataUrl } from '../../utils/image';
import { Button } from '../ui/Button';
import type { AppAppearanceDto, SetAppAppearanceRequest } from '../../types';

/** Matches `AppThemeCatalog` on the server. */
const BLUR_LIMITS = { min: 0, max: 40, default: 18 };
const OPACITY_LIMITS = { min: 20, max: 100, default: 100 };

/**
 * Full-site appearance controls: theme picker plus the personal background
 * image with blur/opacity.
 *
 * Hooks run unconditionally; the ownership gate returns after all of them so
 * the hook order never changes between renders.
 */
export function AppAppearanceSettings() {
  const queryClient = useQueryClient();
  const { data: appearance, isLoading } = useQuery({
    queryKey: APPEARANCE_QUERY_KEY,
    queryFn: async () => (await referralsApi.getAppAppearance()).data,
    staleTime: 30_000,
  });

  const {
    owned,
    theme,
    backgroundImageUrl: imageUrl,
    backgroundBlur,
    backgroundOpacity,
    gradientStart,
    gradientEnd,
    previewGradient,
  } = useAppAppearance();

  const [previewBlur, setPreviewBlur] = useState<number | null>(null);
  const [previewOpacity, setPreviewOpacity] = useState<number | null>(null);

  const commit = useMutation({
    mutationKey: APPEARANCE_MUTATION_KEY,
    // The API returns the full appearance for every partial update.
    scope: { id: 'app-appearance' },
    mutationFn: (payload: SetAppAppearanceRequest) =>
      referralsApi.setAppAppearance(payload),
    onSuccess: async (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось сохранить оформление');
        return;
      }

      const result = response.data;
      await queryClient.cancelQueries({ queryKey: APPEARANCE_QUERY_KEY });
      queryClient.setQueryData<AppAppearanceDto>(APPEARANCE_QUERY_KEY, (previous) => previous && ({
        owned: previous.owned,
        theme: result.theme ?? null,
        backgroundBlur: result.backgroundBlur,
        backgroundOpacity: result.backgroundOpacity,
        hasBackgroundImage: result.hasBackgroundImage,
        backgroundImageUpdatedAt: result.backgroundImageUpdatedAt ?? null,
        gradientStart: result.gradientStart ?? previous.gradientStart ?? null,
        gradientEnd: result.gradientEnd ?? previous.gradientEnd ?? null,
      }));
    },
    onError: (error) => {
      void queryClient.invalidateQueries({ queryKey: APPEARANCE_QUERY_KEY });
      const e = error as { response?: { data?: { error?: string } } };
      toast.error(e.response?.data?.error || 'Не удалось сохранить оформление');
    },
  });

  const [uploading, setUploading] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleImageFile = async (file: File) => {
    if (uploading || !file) return;
    setUploading(true);
    try {
      const dataUrl = await fileToAppBackgroundDataUrl(file);
      const response = await commit.mutateAsync({ backgroundImageDataUrl: dataUrl });
      if (response.data.success) toast.success('Фоновая картинка обновлена');
    } catch (error) {
      // HTTP failures are already reported by the mutation's onError; only
      // local image-processing errors need an extra toast here.
      const e = error as { response?: unknown };
      if (!e.response) {
        toast.error(
          error instanceof Error ? error.message : 'Не удалось загрузить изображение',
        );
      }
    } finally {
      setUploading(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  // ── guards (after every hook) ────────────────────────────────
  if (isLoading) {
    return <p className="py-4 text-center text-sm text-dark-textMuted">Загрузка...</p>;
  }

  if (!appearance) {
    return (
      <p className="py-4 text-center text-sm text-dark-textMuted">
        Не удалось загрузить настройки оформления
      </p>
    );
  }

  if (!owned) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-dark-textMuted">
          Оформление всего приложения — платная косметика. Купите его в магазине наград за
          KepkaCoin: откроются семь тем (хакерская, космическая, VS Code, математическая,
          светлая, градиент и свой градиент) и своя фоновая картинка с размытием.
        </p>
        <Link to="/profile?tab=referrals" className="btn btn-primary inline-flex items-center gap-1">
          Перейти в магазин
        </Link>
      </div>
    );
  }

  const blur = previewBlur ?? backgroundBlur;
  const opacity = previewOpacity ?? backgroundOpacity;
  const activeTheme = appThemeOption(theme);

  return (
    <div className="space-y-4">
      {/* ── theme picker ───────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {APP_THEMES.map((option) => {
          const selected = theme === option.code;
          const swatch =
            option.code === CUSTOM_GRADIENT_THEME
              ? `linear-gradient(135deg, ${gradientStart}, ${gradientEnd})`
              : option.swatch;
          return (
            <button
              key={option.code}
              type="button"
              aria-pressed={selected}
              title={option.description}
              onClick={() => commit.mutate({ theme: option.code })}
              disabled={commit.isPending}
              className={`group relative overflow-hidden rounded-2xl border p-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-70 ${
                selected
                  ? 'border-dark-text ring-2 ring-primary-500'
                  : 'border-dark-border hover:border-amber-300/40'
              }`}
            >
              <span
                aria-hidden="true"
                className="mb-2 block h-12 w-full rounded-xl ring-1 ring-white/10"
                style={{ background: swatch }}
              />
              <span className="flex items-center gap-1.5 text-sm font-medium text-dark-text">
                <span aria-hidden="true">{option.icon}</span>
                {option.title}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-dark-textMuted">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-dark-textMuted">
        Активная тема: <span className="font-medium text-dark-text">{activeTheme.title}</span>.
        Тема применяется ко всем страницам портала и запоминается на вашем аккаунте.
      </p>

      {/* ── custom gradient colours ────────────────────────── */}
      {theme === CUSTOM_GRADIENT_THEME && (
        <div className="space-y-2 rounded-2xl border border-dark-border p-3">
          <p className="text-xs font-medium tracking-wide text-dark-textMuted">
            Цвета градиента
          </p>
          <div className="flex flex-wrap gap-3">
            <GradientColorInput
              label="Первый цвет"
              value={gradientStart}
              onPreview={(hex) => previewGradient('gradientStart', hex)}
              onCommit={(hex) => commit.mutate({ gradientStart: hex })}
            />
            <GradientColorInput
              label="Второй цвет"
              value={gradientEnd}
              onPreview={(hex) => previewGradient('gradientEnd', hex)}
              onCommit={(hex) => commit.mutate({ gradientEnd: hex })}
            />
          </div>
          <p className="text-xs text-dark-textMuted">
            Градиент строится из этих двух цветов и плавно переливается по всему порталу.
          </p>
        </div>
      )}

      {/* ── background image ───────────────────────────────── */}
      <p className="text-xs font-medium tracking-wide text-dark-textMuted">Фоновая картинка</p>

      {imageUrl ? (
        <div className="relative h-36 overflow-hidden rounded-2xl border border-dark-border">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url("${imageUrl}")`, filter: `blur(${blur}px)`, opacity: opacity / 100, transform: 'scale(1.06)' }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-dark-bg opacity-50"
            style={{ backgroundImage: 'var(--app-theme-gradient, none)' }}
          />
          <div className="relative flex h-full flex-col justify-between p-3">
            <span className="self-start rounded-full bg-dark-card/85 px-2.5 py-1 text-xs text-dark-text">
              Так фон выглядит за приложением
            </span>
            <div className="flex gap-2">
              <label className="btn btn-ghost cursor-pointer text-sm">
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
                {uploading ? 'Загрузка...' : 'Заменить'}
              </label>
              <Button
                variant="ghost"
                size="sm"
                disabled={commit.isPending}
                onClick={() => commit.mutate({ removeBackgroundImage: true })}
              >
                Удалить
              </Button>
            </div>
          </div>
        </div>
      ) : (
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
            {uploading ? 'Загрузка...' : 'Выбрать файл'}
          </label>
          <span className="text-xs text-dark-textMuted">
            JPEG, PNG или WebP. Картинка растянется на весь экран.
          </span>
        </div>
      )}

      {/* ── sliders ────────────────────────────────────────── */}
      <p className="text-xs font-medium tracking-wide text-dark-textMuted">Настройки фона</p>
      <div className="space-y-2">
        <RangeInput
          label="Размытие"
          suffix=" px"
          value={blur}
          confirmed={backgroundBlur}
          min={BLUR_LIMITS.min}
          max={BLUR_LIMITS.max}
          onPreview={setPreviewBlur}
          onCommit={(value) => commit.mutate({ backgroundBlur: value })}
        />
        <RangeInput
          label="Непрозрачность"
          suffix="%"
          value={opacity}
          confirmed={backgroundOpacity}
          min={OPACITY_LIMITS.min}
          max={OPACITY_LIMITS.max}
          onPreview={setPreviewOpacity}
          onCommit={(value) => commit.mutate({ backgroundOpacity: value })}
        />
      </div>
      {!imageUrl && (
        <p className="text-xs text-dark-textMuted">
          Настройки размытия и прозрачности применятся, когда вы добавите картинку.
        </p>
      )}

      {/* ── reset ──────────────────────────────────────────── */}
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          disabled={commit.isPending}
          onClick={() => {
            commit.mutate({
              theme: DEFAULT_APP_THEME,
              backgroundBlur: BLUR_LIMITS.default,
              backgroundOpacity: OPACITY_LIMITS.default,
              removeBackgroundImage: true,
              gradientStart: DEFAULT_GRADIENT_START,
              gradientEnd: DEFAULT_GRADIENT_END,
            });
          }}
        >
          Сбросить оформление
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
  /** Unit shown after the value, e.g. " px" or "%". */
  suffix: string;
  /** Live value shown by the control (server value or optimistic preview). */
  value: number;
  /** Current portal value, including any save in progress. */
  confirmed: number;
  min: number;
  max: number;
  onPreview: (value: number | null) => void;
  onCommit: (value: number) => void;
}

function RangeInput({
  label,
  suffix,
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
    if (next === null) return;
    if (next !== confirmed) onCommit(next);
    onPreview(null);
  };

  return (
    <label className="flex items-center gap-2 text-xs text-dark-textMuted">
      <span className="min-w-24 shrink-0 font-medium text-dark-text">{label}</span>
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
      <span className="w-14 shrink-0 text-right font-mono">
        {localValue}
        {suffix}
      </span>
    </label>
  );
}

// ═══════════════════════════════════════════════════════════════════
//  Custom-gradient colour picker
// ═══════════════════════════════════════════════════════════════════

interface GradientColorInputProps {
  label: string;
  /** Current live `#rrggbb` value (always valid). */
  value: string;
  /** Live preview while the picker is open. */
  onPreview: (hex: string | null) => void;
  /** Persist the final colour when the native picker confirms it. */
  onCommit: (hex: string) => void;
}

function GradientColorInput({ label, value, onPreview, onCommit }: GradientColorInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const commitValue = useEffectEvent((raw: string) => {
    const color = normalizeHexColor(raw);
    if (color) onCommit(color);
    onPreview(null);
  });
  const clearPreview = useEffectEvent(() => onPreview(null));

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    // React's onChange also fires during live edits. Native change fires on commit.
    const handleChange = () => commitValue(input.value);
    input.addEventListener('change', handleChange);
    return () => {
      input.removeEventListener('change', handleChange);
      clearPreview();
    };
  }, []);

  return (
    <label className="flex items-center gap-2 text-xs text-dark-textMuted">
      <input
        ref={inputRef}
        type="color"
        value={value}
        onInput={(event) => onPreview(event.currentTarget.value)}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-dark-border bg-transparent p-0.5"
        aria-label={label}
      />
      <span className="font-mono uppercase text-dark-text">{value}</span>
    </label>
  );
}
