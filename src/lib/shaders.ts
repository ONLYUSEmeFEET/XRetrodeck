import type { CSSProperties } from 'react';
import type { ShaderPreset } from '../types';

export interface ShaderPresetMeta {
  id: ShaderPreset;
  label: string;
  description: string;
  overlayClass?: string;
}

export const SHADER_PRESETS: ShaderPresetMeta[] = [
  {
    id: 'none',
    label: 'None (Clean)',
    description: 'Raw console pixels with no overlay.',
  },
  {
    id: 'crt',
    label: 'CRT Scanlines',
    description: 'Classic horizontal tube scanlines.',
    overlayClass: 'shader-crt',
  },
  {
    id: 'lcd',
    label: 'LCD Pixel Grid',
    description: 'Handheld dot-matrix pixel grid.',
    overlayClass: 'shader-lcd',
  },
  {
    id: 'sharp_bilinear',
    label: 'Soft Bilinear',
    description: 'Gentle smoothing to reduce shimmer.',
  },
  {
    id: 'warm_phosphor',
    label: 'Warm Phosphor',
    description: 'Warm CRT glow, scanlines, and soft vignette.',
    overlayClass: 'shader-warm-phosphor',
  },
  {
    id: 'mono_gb',
    label: 'Classic DMG Green',
    description: 'Olive monochrome LCD tint and grid.',
    overlayClass: 'shader-mono-gb',
  },
];

export function getShaderPresetMeta(preset: ShaderPreset): ShaderPresetMeta {
  return SHADER_PRESETS.find((p) => p.id === preset) || SHADER_PRESETS[0];
}

export function getCanvasDisplayStyle(opts: {
  shaderPreset: ShaderPreset;
  videoSmooth: boolean;
  brightness: number;
  contrast: number;
}): CSSProperties {
  const filters: string[] = [];
  if (opts.brightness !== 100) filters.push(`brightness(${opts.brightness}%)`);
  if (opts.contrast !== 100) filters.push(`contrast(${opts.contrast}%)`);

  if (opts.shaderPreset === 'warm_phosphor') {
    filters.push('sepia(0.18)', 'saturate(1.12)');
  } else if (opts.shaderPreset === 'mono_gb') {
    filters.push('grayscale(1)', 'sepia(0.9)', 'hue-rotate(42deg)', 'saturate(1.35)');
  }

  const useSmooth = opts.videoSmooth || opts.shaderPreset === 'sharp_bilinear';

  return {
    imageRendering: useSmooth ? 'auto' : 'pixelated',
    filter: filters.length > 0 ? filters.join(' ') : undefined,
  };
}
