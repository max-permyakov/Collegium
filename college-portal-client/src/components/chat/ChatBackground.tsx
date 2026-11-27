import { memo, useEffect, useRef } from 'react';

export interface ChatBackgroundProps {
  /** Effect code from `ChatBackgroundCatalog`; null renders only the image. */
  effect?: string | null;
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

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  char?: string;
  len?: number;
}

const MATRIX_CHARS =
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホ0123456789ABCDEF';

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

const pick = (text: string) => text[Math.floor(Math.random() * text.length)] ?? '0';

function createParticles(effect: string, width: number, height: number): Particle[] {
  const area = width * height;

  switch (effect) {
    case 'matrix': {
      const columns = Math.max(8, Math.floor(width / 18));
      return Array.from({ length: columns }, (_, index) => ({
        x: index * 18 + randomBetween(2, 8),
        y: randomBetween(-height, height),
        vx: 0,
        vy: randomBetween(40, 110),
        size: randomBetween(12, 17),
        alpha: 1,
        phase: 0,
        char: pick(MATRIX_CHARS),
      }));
    }
    case 'stars': {
      const count = Math.min(18, Math.max(6, Math.floor(area / 90_000)));
      return Array.from({ length: count }, () => ({
        x: randomBetween(0, width),
        y: randomBetween(-height * 0.2, height * 0.8),
        vx: randomBetween(-140, -60),
        vy: randomBetween(60, 130),
        size: randomBetween(1.2, 2.2),
        alpha: randomBetween(0.5, 1),
        phase: randomBetween(0, Math.PI * 2),
        len: randomBetween(50, 150),
      }));
    }
    case 'snow': {
      const count = Math.min(140, Math.max(30, Math.floor(area / 9_000)));
      return Array.from({ length: count }, () => ({
        x: randomBetween(0, width),
        y: randomBetween(0, height),
        vx: randomBetween(-12, 12),
        vy: randomBetween(14, 42),
        size: randomBetween(1, 3.4),
        alpha: randomBetween(0.35, 0.9),
        phase: randomBetween(0, Math.PI * 2),
      }));
    }
    case 'bubbles': {
      const count = Math.min(40, Math.max(10, Math.floor(area / 30_000)));
      return Array.from({ length: count }, () => ({
        x: randomBetween(0, width),
        y: randomBetween(0, height),
        vx: 0,
        vy: randomBetween(14, 38),
        size: randomBetween(3, 11),
        alpha: randomBetween(0.18, 0.5),
        phase: randomBetween(0, Math.PI * 2),
      }));
    }
    case 'fireflies': {
      const count = Math.min(30, Math.max(8, Math.floor(area / 45_000)));
      return Array.from({ length: count }, () => ({
        x: randomBetween(0, width),
        y: randomBetween(0, height),
        vx: randomBetween(-9, 9),
        vy: randomBetween(-9, 9),
        size: randomBetween(1.4, 3),
        alpha: randomBetween(0.5, 1),
        phase: randomBetween(0, Math.PI * 2),
      }));
    }
    default:
      return [];
  }
}

/**
 * Renders the purchased chat background behind the message list: an optional
 * custom image plus one animated canvas effect. Brightness, speed and opacity
 * are the same settings the server stores per user.
 */
export const ChatBackground = memo(function ChatBackground({
  effect,
  brightness = 100,
  speed = 100,
  opacity = 100,
  imageUrl,
  className,
}: ChatBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!effect) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const speedFactor = Math.max(0.05, speed / 100);
    let width = 1;
    let height = 1;
    let particles: Particle[] = [];
    let raf = 0;
    let lastFrame = 0;
    let elapsed = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      const rect = parent?.getBoundingClientRect();
      width = Math.max(1, Math.round(rect?.width ?? canvas.clientWidth ?? 1));
      height = Math.max(1, Math.round(rect?.height ?? canvas.clientHeight ?? 1));

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      particles = createParticles(effect, width, height);
    };

    const drawMatrix = (dt: number) => {
      const fontSize = 14;
      for (const column of particles) {
        column.y += column.vy * speedFactor * dt;
        if (column.y - fontSize * 10 > height) {
          column.y = randomBetween(-height * 0.5, -fontSize);
          column.vy = randomBetween(40, 110);
          column.char = pick(MATRIX_CHARS);
        }

        for (let step = 0; step < 9; step += 1) {
          const y = column.y - step * fontSize;
          if (y < -fontSize || y > height + fontSize) continue;
          const fade = (1 - step / 9) * 0.55;
          ctx.fillStyle =
            step === 0
              ? `rgba(190, 255, 210, ${0.85 * fade + 0.15})`
              : `rgba(74, 222, 128, ${fade})`;
          ctx.font = `${column.size}px "JetBrains Mono", monospace`;
          ctx.fillText(step === 0 ? column.char ?? '0' : pick(MATRIX_CHARS), column.x, y);
        }
      }
    };

    const drawStars = (dt: number) => {
      for (const star of particles) {
        star.x += star.vx * speedFactor * dt;
        star.y += star.vy * speedFactor * dt;
        star.phase += dt * 2;

        if (star.x < -star.len! || star.y > height + star.len!) {
          star.x = randomBetween(0, width + width * 0.3);
          star.y = randomBetween(-height * 0.3, height * 0.35);
          star.vx = randomBetween(-140, -60);
          star.vy = randomBetween(60, 130);
          star.len = randomBetween(50, 150);
          star.alpha = randomBetween(0.5, 1);
        }

        const length = star.len ?? 80;
        const tailX = star.x - length * 0.55;
        const tailY = star.y - length * 0.83;
        const gradient = ctx.createLinearGradient(tailX, tailY, star.x, star.y);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gradient.addColorStop(1, `rgba(255, 255, 255, ${star.alpha})`);

        ctx.strokeStyle = gradient;
        ctx.lineWidth = star.size;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(star.x, star.y);
        ctx.stroke();
      }
    };

    const drawSnow = (dt: number) => {
      for (const flake of particles) {
        flake.phase += dt * 1.2;
        flake.x += (flake.vx + Math.sin(flake.phase) * 12) * speedFactor * dt;
        flake.y += flake.vy * speedFactor * dt;

        if (flake.y > height + 4) {
          flake.y = -4;
          flake.x = randomBetween(0, width);
        }
        if (flake.x < -4) flake.x = width + 4;
        if (flake.x > width + 4) flake.x = -4;

        ctx.fillStyle = `rgba(255, 255, 255, ${flake.alpha})`;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawBubbles = (dt: number) => {
      for (const bubble of particles) {
        bubble.phase += dt * 1.4;
        bubble.x += Math.sin(bubble.phase) * 10 * dt * speedFactor;
        bubble.y -= bubble.vy * speedFactor * dt;

        if (bubble.y < -bubble.size * 2) {
          bubble.y = height + bubble.size * 2;
          bubble.x = randomBetween(0, width);
        }

        ctx.strokeStyle = `rgba(147, 197, 253, ${bubble.alpha})`;
        ctx.fillStyle = `rgba(191, 219, 254, ${bubble.alpha * 0.22})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 255, 255, ${bubble.alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(
          bubble.x - bubble.size * 0.35,
          bubble.y - bubble.size * 0.35,
          Math.max(0.6, bubble.size * 0.18),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    };

    const drawFireflies = (dt: number) => {
      for (const fly of particles) {
        fly.phase += dt * 1.8;
        fly.vx += randomBetween(-6, 6) * dt;
        fly.vy += randomBetween(-6, 6) * dt;
        fly.vx = Math.max(-14, Math.min(14, fly.vx));
        fly.vy = Math.max(-14, Math.min(14, fly.vy));
        fly.x += fly.vx * speedFactor * dt;
        fly.y += fly.vy * speedFactor * dt;

        if (fly.x < -10) fly.x = width + 10;
        if (fly.x > width + 10) fly.x = -10;
        if (fly.y < -10) fly.y = height + 10;
        if (fly.y > height + 10) fly.y = -10;

        const glow = (0.55 + Math.sin(fly.phase) * 0.35) * fly.alpha;
        const radius = fly.size * (2.4 + Math.sin(fly.phase * 1.3) * 0.6);
        const gradient = ctx.createRadialGradient(fly.x, fly.y, 0, fly.x, fly.y, radius * 4);
        gradient.addColorStop(0, `rgba(253, 224, 71, ${glow})`);
        gradient.addColorStop(0.35, `rgba(250, 204, 21, ${glow * 0.45})`);
        gradient.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(fly.x, fly.y, radius * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawAurora = (dt: number) => {
      elapsed += dt * speedFactor;
      const t = elapsed * 0.35;
      ctx.globalCompositeOperation = 'lighter';

      const bands = [
        { hue: 160, base: height * 0.28, amp: height * 0.1, phase: 0 },
        { hue: 200, base: height * 0.4, amp: height * 0.14, phase: 2.1 },
        { hue: 280, base: height * 0.52, amp: height * 0.11, phase: 4.2 },
      ];

      for (const band of bands) {
        const gradient = ctx.createLinearGradient(0, band.base - band.amp * 2, 0, height);
        gradient.addColorStop(0, `hsla(${band.hue}, 85%, 62%, 0)`);
        gradient.addColorStop(0.45, `hsla(${band.hue}, 85%, 58%, 0.16)`);
        gradient.addColorStop(1, 'hsla(220, 85%, 50%, 0)');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 16) {
          const y =
            band.base +
            Math.sin(x * 0.004 + t + band.phase) * band.amp +
            Math.sin(x * 0.011 - t * 0.7 + band.phase) * band.amp * 0.35;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
    };

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      switch (effect) {
        case 'matrix':
          drawMatrix(dt);
          break;
        case 'stars':
          drawStars(dt);
          break;
        case 'snow':
          drawSnow(dt);
          break;
        case 'bubbles':
          drawBubbles(dt);
          break;
        case 'fireflies':
          drawFireflies(dt);
          break;
        case 'aurora':
          drawAurora(dt);
          break;
        default:
          break;
      }
    };

    const frame = (time: number) => {
      raf = window.requestAnimationFrame(frame);
      if (!lastFrame) lastFrame = time;
      const delta = (time - lastFrame) / 1000;
      // 30 fps is enough for ambient motion and saves battery on phones.
      if (delta < 1 / 30) return;
      lastFrame = time;
      draw(Math.min(0.06, delta));
    };

    resize();

    if (reduceMotion) {
      draw(0);
    } else {
      raf = window.requestAnimationFrame(frame);
    }

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            if (reduceMotion) draw(0);
          })
        : null;
    observer?.observe(canvas.parentElement ?? canvas);

    return () => {
      window.cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [effect, speed]);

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
