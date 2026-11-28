import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { referralsApi } from '../../services/api';
import {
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

const APPEARANCE_QUERY_KEY = ['referrals', 'appearance'] as const;

/** Matches `AppThemeCatalog` on the server. */
const BLUR_LIMITS = { min: 0, max: 40, default: 18 };
const OPACITY_LIMITS = { min: 20, max: 100, default: 100 };

/**
 * Full-site appearance controls: theme picker plus the personal background
 * image with blur/opacity. Owns the `['referrals','appearance']` query, which
 * `AppAppearanceProvider` also reads, so every change repaints the whole portal.
 *
 * Hooks run unconditionally; the ownership gate returns after all of them so
 * the hook order never changes between renders.
 */
export function AppAppearanceSettings() {
  const queryClient = useQueryClient();

  const query = useQuery<AppAppearanceDto>({
    queryKey: APPEARANCE_QUERY_KEY,
    queryFn: async () => (await referralsApi.getAppAppearance()).data,
    staleTime: 30_000,
  });

  const data = query.data;

  // Optimistic mirror so sliders and theme tiles react before the round-trip.
  const [preview, setPreview] = useState<{
    theme?: string | null;
    backgroundBlur?: number;
    backgroundOpacity?: number;
    gradientStart?: string;
    gradientEnd?: string;
  }>({});

  const commit = useMutation({
    mutationFn: (payload: SetAppAppearanceRequest) =>
      referralsApi.setAppAppearance(payload),
    onSuccess: (response) => {
      if (!response.data.success) {
        toast.error(response.data.error || 'Не удалось сохранить оформление');
        setPreview({});
        return;
      }

      const result = response.data;
      // Push the confirmed state straight into the shared cache: the provider
      // outside the router applies the theme and background immediately.
      queryClient.setQueryData<AppAppearanceDto>(APPEARANCE_QUERY_KEY, (previous) => ({
        owned: previous?.owned ?? true,
        theme: result.theme ?? null,
        backgroundBlur: result.backgroundBlur,
        backgroundOpacity: result.backgroundOpacity,
        hasBackgroundImage: result.hasBackgroundImage,
        backgroundImageUpdatedAt: result.backgroundImageUpdatedAt ?? null,
        gradientStart: result.gradientStart ?? previous?.gradientStart ?? null,
        gradientEnd: result.gradientEnd ?? previous?.gradientEnd ?? null,
      }));
      setPreview({});
    },
    onError: (error) => {
      setPreview({});
      // A colour preview may have already repainted the portal; refetch so the
      // gradient falls back to the last saved values.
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
  if (query.isLoading) {
    return <p className="py-4 text-center text-sm text-dark-textMuted">Загрузка...</p>;
  }

  if (!data) {
    return (
      <p className="py-4 text-center text-sm text-dark-textMuted">
        Не удалось загрузить настройки оформления
      </p>
    );
  }

  if (!data.owned) {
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

  const theme = preview.theme !== undefined ? preview.theme : data.theme ?? DEFAULT_APP_THEME;
  const blur = preview.backgroundBlur ?? data.backgroundBlur;
  const opacity = preview.backgroundOpacity ?? data.backgroundOpacity;
  const activeTheme = appThemeOption(theme);
  const gradientStart =
    preview.gradientStart ?? normalizeHexColor(data.gradientStart) ?? DEFAULT_GRADIENT_START;
  const gradientEnd =
    preview.gradientEnd ?? normalizeHexColor(data.gradientEnd) ?? DEFAULT_GRADIENT_END;

  const imageUrl = data.hasBackgroundImage
    ? referralsApi.appBackgroundImageUrl(data.backgroundImageUpdatedAt)
    : null;

  const pickTheme = (code: string) => {
    setPreview((prev) => ({ ...prev, theme: code }));
    // Repaint the portal immediately; `onError` refetches if the save fails.
    queryClient.setQueryData<AppAppearanceDto>(APPEARANCE_QUERY_KEY, (previous) =>
      previous ? { ...previous, theme: code === DEFAULT_APP_THEME ? null : code } : previous,
    );
    commit.mutate({ theme: code });
  };

  // Colours repaint the whole portal while the picker is open, so the preview
  // goes through the shared cache the provider reads. A failed save refetches
  // the confirmed values and the gradient reverts.
  const previewGradient = (
    field: 'gradientStart' | 'gradientEnd',
    hex: string,
  ) => {
    setPreview((prev) => ({ ...prev, [field]: hex }));
    queryClient.setQueryData<AppAppearanceDto>(APPEARANCE_QUERY_KEY, (previous) =>
      previous ? { ...previous, [field]: hex } : previous,
    );
  };

  return (
    <div className="space-y-4">
      {/* ── theme picker ───────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {APP_THEMES.map((option) => {
          const selected = theme === option.code;
          const swatch =
            option.code === CUSTOM_GRADIENT_THEME
              ? `linear-gradient(135deg, #140a24 0%, ${gradientStart} 55%, ${gradientEnd} 100%)`
              : option.swatch;
          return (
            <button
              key={option.code}
              type="button"
              aria-pressed={selected}
              title={option.description}
              onClick={() => pickTheme(option.code)}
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
              onChange={(hex) => previewGradient('gradientStart', hex)}
              onCommit={(hex) => commit.mutate({ gradientStart: hex })}
            />
            <GradientColorInput
              label="Второй цвет"
              value={gradientEnd}
              onChange={(hex) => previewGradient('gradientEnd', hex)}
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
            style={{ backgroundImage: `url("${imageUrl}")`, filter: `blur(${blur}px)`, transform: 'scale(1.06)' }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-dark-bg/45" />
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
          confirmed={data.backgroundBlur}
          min={BLUR_LIMITS.min}
          max={BLUR_LIMITS.max}
          onPreview={(value) => setPreview((prev) => ({ ...prev, backgroundBlur: value }))}
          onCommit={(value) => commit.mutate({ backgroundBlur: value })}
        />
        <RangeInput
          label="Непрозрачность"
          suffix="%"
          value={opacity}
          confirmed={data.backgroundOpacity}
          min={OPACITY_LIMITS.min}
          max={OPACITY_LIMITS.max}
          onPreview={(value) => setPreview((prev) => ({ ...prev, backgroundOpacity: value }))}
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
            setPreview({
              theme: DEFAULT_APP_THEME,
              backgroundBlur: BLUR_LIMITS.default,
              backgroundOpacity: OPACITY_LIMITS.default,
              gradientStart: DEFAULT_GRADIENT_START,
              gradientEnd: DEFAULT_GRADIENT_END,
            });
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
  /** Last value the server confirmed; commits only when the user differs. */
  confirmed: number;
  min: number;
  max: number;
  onPreview: (value: number) => void;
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
    if (next === null || next === confirmed) return;
    onCommit(next);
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
  onChange: (hex: string) => void;
  /** Persist the final colour once the picker loses focus. */
  onCommit: (hex: string) => void;
}

function GradientColorInput({ label, value, onChange, onCommit }: GradientColorInputProps) {
  // Baseline = colour the server last confirmed. Tracked locally because the
  // live preview also writes the shared cache, which would otherwise look like
  // a confirmed value and skip the save.
  const lastSavedRef = useRef(value);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  // External updates (server response, reset button) resync the baseline as
  // long as the user is not mid-edit.
  useEffect(() => {
    if (!dirtyRef.current) lastSavedRef.current = value;
  }, [value]);

  const commitValue = (hex: string) => {
    dirtyRef.current = false;
    if (hex === lastSavedRef.current) return;
    lastSavedRef.current = hex;
    onCommit(hex);
  };

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Native colour pickers fire `input` continuously while dragging and do not
  // always blur when they close, so the final value is also saved on a short
  // debounce. Blur commits immediately.
  const handleChange = (raw: string) => {
    const hex = normalizeHexColor(raw);
    if (!hex) return;
    dirtyRef.current = true;
    onChange(hex);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      commitValue(hex);
    }, 500);
  };

  useEffect(() => clearTimer, []);

  return (
    <label className="flex items-center gap-2 text-xs text-dark-textMuted">
      <input
        type="color"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => {
          clearTimer();
          commitValue(value);
        }}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-dark-border bg-transparent p-0.5"
        aria-label={label}
      />
      <span className="font-mono uppercase text-dark-text">{value}</span>
    </label>
  );
}
