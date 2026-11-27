import { memo, useEffect, useRef } from 'react';
import {
  chatBackgroundTint,
  type ChatBackgroundTintOption,
} from '../../utils/chatBackground';

export interface ChatBackgroundProps {
  /** Effect code from `ChatBackgroundCatalog`; null renders only the image. */
  effect?: string | null;
  /** Tint code from `ChatBackgroundCatalog.Tints`; null/'auto' keeps native colours. */
  tint?: string | null;
  /** Brightness in percent, 100 = neutral. */
  brightness?: number;
  /** Animation speed in percent, 100 = normal. */
  speed?: number;
  /** Global opacity in percent. */
  opacity?: number;
  /** Custom background image URL (served by the API). */
  imageUrl?: string | null;
  className?: string;
}

type Ctx2D = CanvasRenderingContext2D;

interface EffectEnv {
  ctx: Ctx2D;
  /** Resolved tint, or undefined to keep the effect's native colours. */
  tint?: ChatBackgroundTintOption;
  /** With a custom image behind, effects must not paint an opaque base. */
  hasImage: boolean;
}

interface EffectApi {
  /** Called on every canvas resize (and once initially). */
  resize(width: number, height: number): void;
  /** Draw one frame. `dt` is already scaled by the speed setting. */
  draw(dt: number): void;
  /** One representative frame for `prefers-reduced-motion`. */
  drawStatic(): void;
}

// ── colour helpers ───────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '').trim();
  const full =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value;

  const int = Number.parseInt(full, 16);
  if (!Number.isFinite(int)) return [255, 255, 255];

  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Смешивает цвет с белым: 0 — исходный, 1 — чисто белый. */
function lighten(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const mix = (channel: number) => Math.round(channel + (255 - channel) * clamp(amount, 0, 1));
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

const between = (min: number, max: number) => min + Math.random() * (max - min);

/** Ограничение значения отрезком. */
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// ══════════════════════════════════════════════════════════════════════
//  Цифровой дождь — те же приёмы, что на welcome-странице (MatrixRain):
//  шлейф за счёт затухания предыдущих кадров, а не ручной отрисовки
//  полупрозрачных символов. Здесь затухание сделано через
//  `destination-out`, поэтому canvas остаётся прозрачным и не закрашивает
//  интерфейс чата.
// ══════════════════════════════════════════════════════════════════════

interface MatrixColumn {
  head: number;
  speed: number;
  /** Sub-row progress, so slow columns skip frames instead of crawling. */
  acc: number;
  glyph: string;
}

const MATRIX_CHARS =
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789<>{}[]()=/*+-#@$%&;:';
const MATRIX_FONT = 15;
const MATRIX_GAP = 15;

/**
 * Сколько «съедает» затухание за кадр. Шлейф получается сам: каждый символ
 * рисуется один раз, а следующие кадры постепенно гасят его в буфере canvas.
 * Глифы шлейфа НЕ перерисовываются — иначе они дребезжат.
 */
const MATRIX_DECAY = 0.13;

const pickChar = (chars: string) => chars[Math.floor(Math.random() * chars.length)] ?? '0';

function createMatrix({ ctx, tint }: EffectEnv): EffectApi {
  // `auto` keeps the classic green; a tint recolours the whole column.
  const body = tint?.primary ?? '#22c55e';

  let width = 1;
  let height = 1;
  let columns: MatrixColumn[] = [];

  const spawn = (initial: boolean): MatrixColumn => ({
    head: initial ? between(-height / MATRIX_FONT, height / MATRIX_FONT) : -between(1, 12),
    speed: between(0.5, 1.15),
    acc: 0,
    glyph: pickChar(MATRIX_CHARS),
  });

  const resize = (w: number, h: number) => {
    width = w;
    height = h;
    const count = Math.max(4, Math.ceil(w / MATRIX_GAP));
    columns = Array.from({ length: count }, () => spawn(true));
  };

  const draw = (dt: number) => {
    const frames = dt * 30;

    // Затухание через destination-out: гасим альфу уже нарисованного, оставляя
    // canvas прозрачным, чтобы не закрашивать интерфейс чата. Глифы не
    // перерисовываются, поэтому шлейф получается плавным, без дребезжания.
    const decay = 1 - Math.pow(1 - MATRIX_DECAY, frames);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.75, decay)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';

    ctx.font = `bold ${MATRIX_FONT}px ${MONO}`;
    ctx.textBaseline = 'top';

    for (let i = 0; i < columns.length; i += 1) {
      const column = columns[i];
      column.acc += column.speed * frames;

      // Ровно одна клетка за шаг: символы не наезжают друг на друга.
      while (column.acc >= 1) {
        column.acc -= 1;
        column.head += 1;

        const y = column.head * MATRIX_FONT;
        if (y > height + MATRIX_FONT) {
          const fresh = spawn(false);
          column.head = fresh.head;
          column.speed = fresh.speed;
          column.glyph = fresh.glyph;
          break;
        }
        if (y < -MATRIX_FONT) continue;

        column.glyph = pickChar(MATRIX_CHARS);
        const x = i * MATRIX_GAP + 1;

        // Символ рисуется один раз; шлейф появляется от затухания альфы в
        // буфере, а не от повторной отрисовки. Голова получает второй проход
        // по той же позиции осветлённым цветом — так она ярче хвоста, но не
        // размывается.
        ctx.fillStyle = withAlpha(body, 0.75);
        ctx.fillText(column.glyph, x, y);
        ctx.fillStyle = lighten(body, 0.3);
        ctx.fillText(column.glyph, x, y);
      }
    }
  };

  const drawStatic = () => {
    ctx.font = `${MATRIX_FONT}px ${MONO}`;
    ctx.textBaseline = 'top';
    for (let i = 0; i < columns.length; i += 1) {
      const x = i * MATRIX_GAP + 1;
      for (let y = 0; y < height; y += MATRIX_FONT * 2.4) {
        ctx.fillStyle = withAlpha(body, 0.06 + Math.random() * 0.08);
        ctx.fillText(pickChar(MATRIX_CHARS), x, y);
      }
    }
  };

  return { resize, draw, drawStatic };
}

// ══════════════════════════════════════════════════════════════════════
//  Звёздное небо — ночной градиент, полоса Млечного Пути, звёзды трёх
//  калибров (пыль, обычные, яркие с крестовым бликом) и редкие метеоры.
//  Небо рисуется один раз в отдельный canvas: на кадр остаётся только
//  drawImage, а не сотни радиальных градиентов.
// ══════════════════════════════════════════════════════════════════════

type StarTier = 0 | 1 | 2;

interface Star {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  twinkle: number;
  phase: number;
  tier: StarTier;
  color: string;
}

interface Meteor {
  x: number;
  y: number;
  /** Unit direction. */
  dx: number;
  dy: number;
  speed: number;
  len: number;
  life: number;
}

/** Звёздные цвета: в основном белые, с редкими голубыми и тёплыми. */
const STAR_COLORS = ['#ffffff', '#ffffff', '#ffffff', '#dbeafe', '#bfdbfe', '#fef9c3', '#e0e7ff'];

function createStarField(count: number, width: number, height: number): Star[] {
  return Array.from({ length: count }, () => {
    const roll = Math.random();
    // 70% пыли, 25% обычных, 5% ярких — так небо не выглядит равномерным.
    const tier: StarTier = roll < 0.7 ? 0 : roll < 0.95 ? 1 : 2;

    return {
      x: Math.random() * width,
      y: Math.random() * height,
      r: tier === 0 ? between(0.35, 0.8) : tier === 1 ? between(0.8, 1.4) : between(1.5, 2.2),
      baseAlpha:
        tier === 0 ? between(0.25, 0.6) : tier === 1 ? between(0.55, 0.9) : between(0.85, 1),
      twinkle: between(0.4, 1.8),
      phase: Math.random() * Math.PI * 2,
      tier,
      color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)] ?? '#ffffff',
    };
  });
}

/**
 * Рисует звёздное поле. `colorOverride` превращает всё поле в один цвет
 * (используется тинтом), иначе каждая звезда сохраняет свой оттенок.
 */
function paintStarField(
  ctx: Ctx2D,
  stars: Star[],
  colorOverride: string | undefined,
  animate: boolean,
  dt: number,
) {
  for (const star of stars) {
    if (animate) star.phase += star.twinkle * dt;

    // Мерцание не до нуля: звезда «дышит», но не гаснет полностью.
    const pulse = animate ? 0.72 + 0.28 * Math.sin(star.phase) : 0.9;
    const alpha = star.baseAlpha * pulse;
    const color = colorOverride ?? star.color;

    if (star.tier === 2) {
      const halo = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.r * 5);
      halo.addColorStop(0, withAlpha(color, alpha * 0.5));
      halo.addColorStop(0.45, withAlpha(color, alpha * 0.12));
      halo.addColorStop(1, withAlpha(color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r * 5, 0, Math.PI * 2);
      ctx.fill();

      // Крестовой блик — главный признак «настоящей» яркой звезды.
      const flare = star.r * 7 * (0.75 + 0.25 * Math.sin(star.phase));
      ctx.strokeStyle = withAlpha(color, alpha * 0.4);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(star.x - flare, star.y);
      ctx.lineTo(star.x + flare, star.y);
      ctx.moveTo(star.x, star.y - flare);
      ctx.lineTo(star.x, star.y + flare);
      ctx.stroke();
    }

    ctx.fillStyle = withAlpha(color, alpha);
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Предрассчитанное ночное небо: градиент, Млечный Путь из мягких сгустков и
 * свечение у горизонта. Пересобирается только при ресайзе.
 */
function buildNightSky(
  width: number,
  height: number,
  tint?: ChatBackgroundTintOption,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));

  const c = canvas.getContext('2d');
  if (!c) return canvas;

  const sky = c.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#04060e');
  sky.addColorStop(0.45, '#080e20');
  sky.addColorStop(0.8, '#0b1430');
  sky.addColorStop(1, '#101a3a');
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);

  // Млечный Путь: диагональная полоса из мягких сгустков разного размера.
  // Плотность выше у оси полосы, поэтому у неё появляется ядро.
  const angle = -0.62;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const cx = width * 0.5;
  const cy = height * 0.55;
  const reach = Math.hypot(width, height) * 0.5;
  const bandColor = tint?.secondary ?? '#8fa8de';

  c.globalCompositeOperation = 'lighter';
  const blobs = Math.max(40, Math.round(reach / 6));
  for (let i = 0; i < blobs; i += 1) {
    const along = (i / blobs) * 2 - 1;
    // Сгустки жмутся к оси полосы, но не строго: у краёв она расплывается.
    const spread = (Math.random() - 0.5) * reach * 0.2;
    const bx = cx + dx * along * reach + dy * spread;
    const by = cy + dy * along * reach - dx * spread;

    const core = clamp(1 - Math.abs(spread) / (reach * 0.1), 0, 1);
    const radius = between(reach * 0.05, reach * 0.13);

    const glow = c.createRadialGradient(bx, by, 0, bx, by, radius);
    glow.addColorStop(0, withAlpha(bandColor, 0.02 + core * 0.04));
    glow.addColorStop(1, withAlpha(bandColor, 0));
    c.fillStyle = glow;
    c.beginPath();
    c.arc(bx, by, radius, 0, Math.PI * 2);
    c.fill();
  }

  // Свечение у горизонта — иначе небо выглядит плоской заливкой.
  const horizonColor = tint?.primary ?? '#3b6fd4';
  const horizon = c.createRadialGradient(
    width * 0.5,
    height * 1.08,
    0,
    width * 0.5,
    height * 1.08,
    height,
  );
  horizon.addColorStop(0, withAlpha(horizonColor, 0.16));
  horizon.addColorStop(1, withAlpha(horizonColor, 0));
  c.fillStyle = horizon;
  c.fillRect(0, 0, width, height);

  c.globalCompositeOperation = 'source-over';
  return canvas;
}

function createStars({ ctx, tint, hasImage }: EffectEnv): EffectApi {
  const starColor = tint?.secondary;
  const meteorColor = tint?.primary ?? '#e0f2fe';

  let width = 1;
  let height = 1;
  let stars: Star[] = [];
  let sky: HTMLCanvasElement | null = null;
  const meteors: Meteor[] = [];
  let meteorTimer = 1.5;

  const resize = (w: number, h: number) => {
    width = w;
    height = h;

    stars = createStarField(Math.min(260, Math.max(70, Math.round((w * h) / 2200))), w, h);
    sky = hasImage ? null : buildNightSky(w, h, tint);
  };

  const spawnMeteor = () => {
    const fromLeft = Math.random() < 0.5;
    const angle = between(Math.PI * 0.15, Math.PI * 0.32) * (fromLeft ? 1 : -1);
    meteors.push({
      x: between(width * 0.1, width * 0.9),
      y: between(-height * 0.1, height * 0.45),
      dx: Math.sin(angle) * (fromLeft ? 1 : -1),
      dy: Math.cos(angle),
      speed: between(420, 780),
      len: between(110, 240),
      life: 1,
    });
  };

  const draw = (dt: number) => {
    ctx.clearRect(0, 0, width, height);
    if (sky) ctx.drawImage(sky, 0, 0, width, height);

    paintStarField(ctx, stars, starColor, true, dt);

    meteorTimer -= dt;
    if (meteorTimer <= 0) {
      spawnMeteor();
      meteorTimer = between(1.5, 4.5);
    }

    ctx.lineCap = 'round';
    for (let i = meteors.length - 1; i >= 0; i -= 1) {
      const meteor = meteors[i];
      meteor.x += meteor.dx * meteor.speed * dt;
      meteor.y += meteor.dy * meteor.speed * dt;
      meteor.life -= dt * 0.55;

      const offscreen =
        meteor.x < -meteor.len ||
        meteor.x > width + meteor.len ||
        meteor.y > height + meteor.len;

      if (meteor.life <= 0 || offscreen) {
        meteors.splice(i, 1);
        continue;
      }

      const tailX = meteor.x - meteor.dx * meteor.len;
      const tailY = meteor.y - meteor.dy * meteor.len;

      const trail = ctx.createLinearGradient(tailX, tailY, meteor.x, meteor.y);
      trail.addColorStop(0, withAlpha(meteorColor, 0));
      trail.addColorStop(0.7, withAlpha(meteorColor, 0.35 * meteor.life));
      trail.addColorStop(1, withAlpha(meteorColor, 0.95 * meteor.life));
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(meteor.x, meteor.y);
      ctx.stroke();

      const headGlow = ctx.createRadialGradient(meteor.x, meteor.y, 0, meteor.x, meteor.y, 6);
      headGlow.addColorStop(0, withAlpha(meteorColor, 0.9 * meteor.life));
      headGlow.addColorStop(1, withAlpha(meteorColor, 0));
      ctx.fillStyle = headGlow;
      ctx.beginPath();
      ctx.arc(meteor.x, meteor.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const drawStatic = () => {
    ctx.clearRect(0, 0, width, height);
    if (sky) ctx.drawImage(sky, 0, 0, width, height);
    paintStarField(ctx, stars, starColor, false, 0);
  };

  return { resize, draw, drawStatic };
}

// ══════════════════════════════════════════════════════════════════════
//  Снегопад — три слоя глубины: мелкая крупа, средние снежинки и крупные
//  мягкие хлопья с шестилучевой формой.
// ══════════════════════════════════════════════════════════════════════

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
  alpha: number;
  layer: 0 | 1 | 2;
}

function createSnow({ ctx, tint, hasImage }: EffectEnv): EffectApi {
  const color = tint?.primary ?? '#e2e8f0';

  let width = 1;
  let height = 1;
  let flakes: Flake[] = [];

  const resize = (w: number, h: number) => {
    width = w;
    height = h;

    const count = Math.min(190, Math.max(50, Math.round((w * h) / 7000)));
    flakes = Array.from({ length: count }, () => {
      const roll = Math.random();
      const layer: 0 | 1 | 2 = roll < 0.55 ? 0 : roll < 0.88 ? 1 : 2;
      const r =
        layer === 0 ? between(0.5, 1.1) : layer === 1 ? between(1.2, 2.2) : between(2.4, 3.8);

      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r,
        // Дальние хлопья движутся медленнее — это и создаёт глубину.
        vy: layer === 0 ? between(16, 30) : layer === 1 ? between(26, 48) : between(38, 66),
        drift: between(8, 20),
        phase: Math.random() * Math.PI * 2,
        alpha:
          layer === 0
            ? between(0.3, 0.6)
            : layer === 1
              ? between(0.5, 0.85)
              : between(0.65, 0.95),
        layer,
      };
    });
  };

  const paintBase = () => {
    ctx.clearRect(0, 0, width, height);
    if (hasImage) return;

    const base = ctx.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, withAlpha(color, 0.07));
    base.addColorStop(0.75, withAlpha(color, 0.02));
    base.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
  };

  const paintFlake = (flake: Flake) => {
    if (flake.layer === 2) {
      const halo = ctx.createRadialGradient(
        flake.x,
        flake.y,
        0,
        flake.x,
        flake.y,
        flake.r * 3.5,
      );
      halo.addColorStop(0, withAlpha(color, flake.alpha * 0.45));
      halo.addColorStop(1, withAlpha(color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r * 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Шестилучевая снежинка — только у крупных, чтобы не шуметь.
      ctx.strokeStyle = withAlpha(color, flake.alpha * 0.85);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let arm = 0; arm < 3; arm += 1) {
        const angle = (arm * Math.PI) / 3;
        const dx = Math.cos(angle) * flake.r * 1.5;
        const dy = Math.sin(angle) * flake.r * 1.5;
        ctx.moveTo(flake.x - dx, flake.y - dy);
        ctx.lineTo(flake.x + dx, flake.y + dy);
      }
      ctx.stroke();
      return;
    }

    ctx.fillStyle = withAlpha(color, flake.alpha);
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fill();
  };

  const draw = (dt: number) => {
    paintBase();

    for (const flake of flakes) {
      flake.phase += dt * (0.9 + flake.layer * 0.35);
      flake.x += Math.sin(flake.phase) * flake.drift * dt;
      flake.y += flake.vy * dt;

      if (flake.y - flake.r > height + 4) {
        flake.y = -flake.r * 2;
        flake.x = Math.random() * width;
      }
      if (flake.x < -flake.r * 4) flake.x = width + flake.r * 4;
      if (flake.x > width + flake.r * 4) flake.x = -flake.r * 4;

      paintFlake(flake);
    }
  };

  const drawStatic = () => {
    paintBase();
    flakes.forEach(paintFlake);
  };

  return { resize, draw, drawStatic };
}

// ══════════════════════════════════════════════════════════════════════
//  Пузырьки — поднимаются снизу, с бликом и светлым ободком.
// ══════════════════════════════════════════════════════════════════════

interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
  alpha: number;
}

function createBubbles({ ctx, tint, hasImage }: EffectEnv): EffectApi {
  const color = tint?.primary ?? '#93c5fd';
  const rim = tint?.secondary ?? '#dbeafe';

  let width = 1;
  let height = 1;
  let bubbles: Bubble[] = [];

  const resize = (w: number, h: number) => {
    width = w;
    height = h;

    const count = Math.min(48, Math.max(12, Math.round((w * h) / 26000)));
    bubbles = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: between(4, 16),
      vy: between(18, 46),
      phase: Math.random() * Math.PI * 2,
      alpha: between(0.25, 0.6),
    }));
  };

  const paintBase = () => {
    ctx.clearRect(0, 0, width, height);
    if (hasImage) return;

    const base = ctx.createLinearGradient(0, height, 0, 0);
    base.addColorStop(0, withAlpha(color, 0.06));
    base.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
  };

  const paintBubble = (bubble: Bubble) => {
    // Тело: прозрачный центр, цвет к краю — так пузырь читается объёмным.
    const body = ctx.createRadialGradient(
      bubble.x - bubble.r * 0.3,
      bubble.y - bubble.r * 0.35,
      bubble.r * 0.1,
      bubble.x,
      bubble.y,
      bubble.r,
    );
    body.addColorStop(0, withAlpha(rim, bubble.alpha * 0.12));
    body.addColorStop(0.72, withAlpha(color, bubble.alpha * 0.16));
    body.addColorStop(1, withAlpha(color, bubble.alpha * 0.5));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = withAlpha(rim, bubble.alpha * 0.75);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2);
    ctx.stroke();

    // Блик сверху слева.
    ctx.fillStyle = withAlpha(rim, bubble.alpha * 0.8);
    ctx.beginPath();
    ctx.arc(
      bubble.x - bubble.r * 0.34,
      bubble.y - bubble.r * 0.36,
      Math.max(0.7, bubble.r * 0.16),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  };

  const draw = (dt: number) => {
    paintBase();

    for (const bubble of bubbles) {
      bubble.phase += dt * 1.5;
      bubble.x += Math.sin(bubble.phase) * 9 * dt;
      bubble.y -= bubble.vy * dt;

      if (bubble.y + bubble.r < -2) {
        bubble.y = height + bubble.r * 2;
        bubble.x = Math.random() * width;
      }

      paintBubble(bubble);
    }
  };

  const drawStatic = () => {
    paintBase();
    bubbles.forEach(paintBubble);
  };

  return { resize, draw, drawStatic };
}

// ══════════════════════════════════════════════════════════════════════
//  Светлячки — тёплые огоньки с плавным блужданием и пульсацией.
// ══════════════════════════════════════════════════════════════════════

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  pulse: number;
}

function createFireflies({ ctx, tint }: EffectEnv): EffectApi {
  const color = tint?.primary ?? '#fde047';

  let width = 1;
  let height = 1;
  let flies: Firefly[] = [];

  const resize = (w: number, h: number) => {
    width = w;
    height = h;

    const count = Math.min(34, Math.max(9, Math.round((w * h) / 42000)));
    flies = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: between(-10, 10),
      vy: between(-10, 10),
      size: between(1.3, 2.6),
      phase: Math.random() * Math.PI * 2,
      pulse: between(0.5, 1.3),
    }));
  };

  const paintFly = (fly: Firefly, glow: number, radius: number) => {
    const halo = ctx.createRadialGradient(fly.x, fly.y, 0, fly.x, fly.y, radius);
    halo.addColorStop(0, withAlpha(color, glow));
    halo.addColorStop(0.4, withAlpha(color, glow * 0.35));
    halo.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(fly.x, fly.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Ядро — иначе на светлом фоне огонёк «плывёт».
    ctx.fillStyle = withAlpha(color, Math.min(1, glow * 1.6));
    ctx.beginPath();
    ctx.arc(fly.x, fly.y, fly.size * 0.7, 0, Math.PI * 2);
    ctx.fill();
  };

  const draw = (dt: number) => {
    ctx.clearRect(0, 0, width, height);

    for (const fly of flies) {
      fly.phase += dt * fly.pulse;
      fly.vx += between(-20, 20) * dt;
      fly.vy += between(-20, 20) * dt;
      fly.vx = Math.max(-18, Math.min(18, fly.vx));
      fly.vy = Math.max(-18, Math.min(18, fly.vy));

      fly.x += fly.vx * dt;
      fly.y += fly.vy * dt;

      if (fly.x < -12) fly.x = width + 12;
      if (fly.x > width + 12) fly.x = -12;
      if (fly.y < -12) fly.y = height + 12;
      if (fly.y > height + 12) fly.y = -12;

      const glow = 0.5 + 0.35 * Math.sin(fly.phase);
      const radius = fly.size * (5 + Math.sin(fly.phase * 1.3) * 1.6);
      paintFly(fly, glow, radius);
    }
  };

  const drawStatic = () => {
    ctx.clearRect(0, 0, width, height);
    flies.forEach((fly) => paintFly(fly, 0.6, fly.size * 5));
  };

  return { resize, draw, drawStatic };
}

// ══════════════════════════════════════════════════════════════════════
//  Северное сияние — ночное небо со звёздами и несколько «штор» света.
//  Каждая штора — мягкое тело по кривой кромки, широкие размытые лучи и
//  светящаяся кромка. Лучи важны: без них сияние читается как обычный
//  градиент, а не как полотнище света.
// ══════════════════════════════════════════════════════════════════════

interface AuroraBand {
  /** Средняя высота кромки. */
  base: number;
  /** Амплитуда волны кромки. */
  amplitude: number;
  phase: number;
  speed: number;
  color: string;
  /** Длина «свисания» шторы вниз. */
  depth: number;
  alpha: number;
  /** Предрассчитанная текстура лучей; строится один раз при ресайзе. */
  texture: HTMLCanvasElement | null;
}

/**
 * Текстура «ткани» шторы: мягкие вертикальные лучи с затуханием к низу.
 * Горизонтальный край тайла проходит между лучами, поэтому текстуру можно
 * повторять без видимого шва. На кадре остаётся только drawImage со сдвигом.
 */
function buildRayTexture(band: AuroraBand, tileWidth: number, tileHeight: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round(tileWidth));
  canvas.height = Math.max(8, Math.round(tileHeight));

  const c = canvas.getContext('2d');
  if (!c) return canvas;

  const gap = 46;
  const count = Math.max(2, Math.round(canvas.width / gap));
  const step = canvas.width / count;

  for (let i = 0; i < count; i += 1) {
    // Луч стоит в середине шага — шов тайла проходит между лучами.
    const x = (i + 0.5) * step;
    const halfWidth = step * between(0.4, 0.75);
    const strength = between(0.35, 1);

    const ray = c.createLinearGradient(x - halfWidth, 0, x + halfWidth, 0);
    ray.addColorStop(0, withAlpha(band.color, 0));
    ray.addColorStop(0.5, withAlpha(band.color, band.alpha * strength * 0.55));
    ray.addColorStop(1, withAlpha(band.color, 0));
    c.fillStyle = ray;
    c.fillRect(x - halfWidth, 0, halfWidth * 2, canvas.height);
  }

  // Вертикальное затухание: у кромки луч яркий, к низу растворяется. Без него
  // у шторы появлялся жёсткий горизонтальный обрез.
  c.globalCompositeOperation = 'destination-in';
  const fade = c.createLinearGradient(0, 0, 0, canvas.height);
  fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
  fade.addColorStop(0.18, 'rgba(0, 0, 0, 0.95)');
  fade.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = fade;
  c.fillRect(0, 0, canvas.width, canvas.height);

  return canvas;
}

function createAurora({ ctx, tint, hasImage }: EffectEnv): EffectApi {
  let width = 1;
  let height = 1;
  let bands: AuroraBand[] = [];
  let stars: Star[] = [];
  let sky: CanvasGradient | null = null;
  let elapsed = 0;

  const resize = (w: number, h: number) => {
    width = w;
    height = h;

    // Классическая палитра сияния: зелень у верхней кромки, бирюза в середине
    // и фиолетовый в глубине. Тинт подменяет тройку одним оттенком, но
    // порядок яркостей сохраняется — иначе сияние становится плоским пятном.
    const primary = tint?.primary ?? '#34d399';
    const secondary = tint?.secondary ?? '#a5b4fc';
    const third = tint?.primary ?? '#22d3ee';

    bands = [
      {
        base: h * 0.18,
        amplitude: h * 0.07,
        phase: 0,
        speed: 0.22,
        color: primary,
        depth: h * 0.36,
        alpha: 0.46,
        texture: null,
      },
      {
        base: h * 0.32,
        amplitude: h * 0.095,
        phase: 2.1,
        speed: 0.16,
        color: third,
        depth: h * 0.32,
        alpha: 0.3,
        texture: null,
      },
      {
        base: h * 0.46,
        amplitude: h * 0.08,
        phase: 4.2,
        speed: 0.12,
        color: secondary,
        depth: h * 0.26,
        alpha: 0.2,
        texture: null,
      },
    ];

    // Текстура лучей: ширина кратна шагу, высота — полной длине шторы.
    for (const band of bands) {
      band.texture = buildRayTexture(band, w * 0.75, band.depth + band.amplitude);
    }

    // Редкие звёзды: без них ночное небо выглядит пустым фоном.
    stars = createStarField(
      Math.min(120, Math.max(30, Math.round((w * h) / 6000))),
      w,
      h,
    ).map((star) => ({ ...star, baseAlpha: star.baseAlpha * 0.6 }));

    sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#02030a');
    sky.addColorStop(0.45, '#060b1c');
    sky.addColorStop(1, '#040711');
  };

  /** Высота кромки шторы в точке x: основная волна плюс мелкая «дрожь». */
  const crestAt = (band: AuroraBand, x: number) =>
    band.base +
    Math.sin(x * 0.0042 + elapsed * band.speed + band.phase) * band.amplitude +
    Math.sin(x * 0.0113 - elapsed * band.speed * 0.7 + band.phase) * band.amplitude * 0.4;

  const paintBand = (band: AuroraBand) => {
    const crestTop = band.base - band.amplitude;
    const crestBottom = band.base + band.depth;

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) ctx.lineTo(x, crestAt(band, x));
    ctx.lineTo(width, height);
    ctx.closePath();

    // 1. Тело шторы: вертикальное затухание от кромки вниз. Один градиент на
    //    полосу дешевле, чем градиент на каждый столбец.
    const body = ctx.createLinearGradient(0, crestTop, 0, crestBottom);
    body.addColorStop(0, withAlpha(band.color, 0));
    body.addColorStop(0.08, withAlpha(band.color, band.alpha * 0.5));
    body.addColorStop(0.32, withAlpha(band.color, band.alpha * 0.22));
    body.addColorStop(0.72, withAlpha(band.color, band.alpha * 0.06));
    body.addColorStop(1, withAlpha(band.color, 0));
    ctx.fillStyle = body;
    ctx.fill();

    // 2. Мягкие лучи внутри шторы. Готовая текстура повторяется со сдвигом:
    //    жёсткие полосы-складки читались как штриховка, а блоки от
    //    прямоугольных градиентов — как артефакты. Текстура уже имеет
    //    вертикальное затухание, поэтому низ шторы не обрезается.
    const texture = band.texture;
    if (texture) {
      // Клип по контуру шторы: текстура не должна светиться выше кромки.
      ctx.save();
      ctx.clip();

      const tileHeight = texture.height;
      const offset = ((elapsed * band.speed * 26) % texture.width) - texture.width;
      for (let x = offset; x < width; x += texture.width) {
        ctx.drawImage(texture, x, crestTop, texture.width, tileHeight);
      }

      ctx.restore();
    }

    // 3. Светящаяся кромка: широкая мягкая подсветка и тонкая яркая линия.
    for (const [weight, alphaScale] of [
      [6, 0.18],
      [1.4, 0.7],
    ] as const) {
      const rim = ctx.createLinearGradient(0, crestTop, 0, band.base + band.amplitude);
      rim.addColorStop(0, withAlpha(band.color, 0));
      rim.addColorStop(0.65, withAlpha(band.color, band.alpha * alphaScale));
      rim.addColorStop(1, withAlpha(band.color, 0));
      ctx.strokeStyle = rim;
      ctx.lineWidth = weight;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 8) {
        const y = crestAt(band, x);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };

  const paintScene = () => {
    ctx.clearRect(0, 0, width, height);

    if (!hasImage) {
      ctx.fillStyle = sky ?? '#040711';
      ctx.fillRect(0, 0, width, height);
      // Звёзды рисуем до сияния: свет штор перекрывает их сверху.
      for (const star of stars) {
        ctx.fillStyle = withAlpha(star.color, star.baseAlpha);
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Аддитивное смешивание: шторы складываются в яркие пересечения.
    ctx.globalCompositeOperation = 'lighter';
    for (const band of bands) paintBand(band);
    ctx.globalCompositeOperation = 'source-over';
  };

  const draw = (dt: number) => {
    elapsed += dt;
    paintScene();
  };

  return { resize, draw, drawStatic: paintScene };
}

// ── factory map ──────────────────────────────────────────────────────

function createEffect(effect: string, env: EffectEnv): EffectApi | null {
  switch (effect) {
    case 'matrix':
      return createMatrix(env);
    case 'stars':
      return createStars(env);
    case 'snow':
      return createSnow(env);
    case 'bubbles':
      return createBubbles(env);
    case 'fireflies':
      return createFireflies(env);
    case 'aurora':
      return createAurora(env);
    default:
      return null;
  }
}

/**
 * Renders the purchased chat background: an optional custom image plus one
 * animated canvas effect, honouring the user's brightness/speed/opacity.
 */
export const ChatBackground = memo(function ChatBackground({
  effect,
  tint,
  brightness = 100,
  speed = 100,
  opacity = 100,
  imageUrl,
  className,
}: ChatBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Speed is read through a ref so dragging the slider does not rebuild the
  // particle field (which would make the animation visibly jump).
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const hasImage = Boolean(imageUrl);
  const resolvedTint = chatBackgroundTint(tint);

  useEffect(() => {
    if (!effect) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const api = createEffect(effect, {
      ctx,
      tint: resolvedTint,
      hasImage,
    });
    if (!api) return;

    const resize = () => {
      const parent = canvas.parentElement;
      const rect = parent?.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect?.width ?? canvas.clientWidth ?? 1));
      const height = Math.max(1, Math.round(rect?.height ?? canvas.clientHeight ?? 1));

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      api.resize(width, height);
    };

    resize();

    let raf = 0;
    let lastFrame = 0;
    let paused = document.hidden;

    const frame = (time: number) => {
      raf = window.requestAnimationFrame(frame);
      if (paused) return;

      if (!lastFrame) lastFrame = time;
      const delta = (time - lastFrame) / 1000;
      // 30 fps is plenty for ambient motion and saves battery on phones.
      if (delta < 1 / 30) return;
      lastFrame = time;

      const dt = Math.min(0.06, delta) * Math.max(0.05, speedRef.current / 100);
      api.draw(dt);
    };

    const onVisibility = () => {
      paused = document.hidden;
      // Skip the accumulated gap so the animation does not jump on return.
      lastFrame = 0;
    };

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            if (reduceMotion) api.drawStatic();
          })
        : null;
    observer?.observe(canvas.parentElement ?? canvas);

    if (reduceMotion) {
      api.drawStatic();
    } else {
      document.addEventListener('visibilitychange', onVisibility);
      raf = window.requestAnimationFrame(frame);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
    };
  }, [effect, resolvedTint, hasImage]);

  if (!effect && !imageUrl) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className ?? ''}`}
      aria-hidden="true"
    >
      {imageUrl && (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: `url("${imageUrl}")`,
            opacity: opacity / 100,
            filter: `brightness(${brightness / 100})`,
          }}
        />
      )}
      {effect && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{
            opacity: opacity / 100,
            filter: `brightness(${brightness / 100})`,
          }}
        />
      )}
    </div>
  );
});
