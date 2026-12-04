import type { ObstacleSpec } from './gameModes';

// Geometry of a runner obstacle. Width follows the label, so blocks stretch
// with their word instead of sitting in a fixed 48 px square.
//
// This module is the browser half of a contract with RunnerReplay.Score on the
// server: the accepted run is re-simulated there, so every number here must
// stay identical to the constants in RunnerReplay.cs or honest runs get
// rejected. Change both sides together.
export const GLYPH_H = 34;
export const BADGE_H = 40;
export const WAVE_W = 96;
export const WAVE_H = 16;
export const IMAGE_FALLBACK_H = 56;
export const WORD_WIDTH_MIN = 48;
export const WORD_WIDTH_PAD = 24;
export const WORD_CHAR_W = 8;
export const WORD_WIDTH_MAX = 400;

export function obstacleBox(spec: ObstacleSpec, useFlying: boolean): { w: number; h: number } {
  if (spec.image) {
    const h = spec.imageHeight ?? (useFlying ? 40 : IMAGE_FALLBACK_H);
    const w = spec.imageWidth ?? Math.floor((h * 14) / 10);
    return { w, h };
  }
  if (spec.style === 'glyph') {
    const h = GLYPH_H;
    return { w: spec.text.length > 2 ? Math.floor((h * 14) / 10) : h, h };
  }
  if (spec.style === 'wave') return { w: WAVE_W, h: WAVE_H };
  return {
    w: Math.min(WORD_WIDTH_MAX, Math.max(WORD_WIDTH_MIN, spec.text.length * WORD_CHAR_W + WORD_WIDTH_PAD)),
    h: BADGE_H,
  };
}
