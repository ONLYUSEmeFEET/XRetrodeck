import { RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { SYSTEMS } from '../lib/cores';
import { getCanvasDisplayStyle, getShaderPresetMeta, SHADER_PRESETS } from '../lib/shaders';
import { DEFAULT_PER_SYSTEM_VIDEO, DEFAULT_PREFERENCES } from '../lib/preferences';
import type { ControllerPreferences, ShaderPreset, SystemId, SystemVideoOverride } from '../types';

interface VideoAndShadersViewProps {
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences) => void;
}

const TEST_BARS = [
  '#ffffff',
  '#facc15',
  '#22d3ee',
  '#4ade80',
  '#e879f9',
  '#f87171',
  '#60a5fa',
];

export function VideoAndShadersView({ prefs, onPrefsChange }: VideoAndShadersViewProps) {
  const activeShader = getShaderPresetMeta(prefs.shaderPreset);
  const canvasStyle = getCanvasDisplayStyle({
    shaderPreset: prefs.shaderPreset,
    videoSmooth: prefs.videoSmooth,
    brightness: prefs.brightness,
    contrast: prefs.contrast,
  });

  const updatePref = <K extends keyof ControllerPreferences>(
    key: K,
    value: ControllerPreferences[K]
  ) => {
    onPrefsChange({ ...prefs, [key]: value });
  };

  const handleSelectShader = (preset: ShaderPreset) => {
    onPrefsChange({
      ...prefs,
      shaderPreset: preset,
      crtShaderEnabled: preset === 'crt' || preset === 'warm_phosphor',
    });
  };

  const handleResetVideoAudio = () => {
    onPrefsChange({
      ...prefs,
      defaultAspectRatio: DEFAULT_PREFERENCES.defaultAspectRatio,
      shaderPreset: DEFAULT_PREFERENCES.shaderPreset,
      shaderIntensity: DEFAULT_PREFERENCES.shaderIntensity,
      crtShaderEnabled: false,
      videoSmooth: DEFAULT_PREFERENCES.videoSmooth,
      brightness: DEFAULT_PREFERENCES.brightness,
      contrast: DEFAULT_PREFERENCES.contrast,
      audioVolume: DEFAULT_PREFERENCES.audioVolume,
      audioMuted: DEFAULT_PREFERENCES.audioMuted,
    });
  };

  const effectiveVol = prefs.audioMuted ? 0 : prefs.audioVolume;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Video, Shaders & Audio</h1>
          <p className="mt-1 text-sm text-slate-400">
            Lightweight display presets and audio controls tuned for smooth Xbox One Edge
            performance with zero WebGL shader overhead.
          </p>
        </div>

        <button
          type="button"
          data-focusable="true"
          onClick={handleResetVideoAudio}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] self-start sm:self-auto whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Display & Audio
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left: Live Display Preview */}
        <section className="lg:col-span-5 rounded-xl border border-white/10 bg-[#171C24] p-5 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Live TV Preview</h2>
            <span className="text-xs text-slate-400 font-mono-tabular">
              {prefs.defaultAspectRatio} · {activeShader.label}
            </span>
          </div>

          <div className="flex items-center justify-center rounded-lg bg-black p-3 min-h-[240px]">
            <div
              className={`relative overflow-hidden bg-black w-full ${
                prefs.defaultAspectRatio === '16:9'
                  ? 'aspect-video'
                  : 'max-w-[360px] aspect-[4/3]'
              }`}
            >
              {/* Retro Test Pattern */}
              <div className="h-full w-full flex flex-col" style={canvasStyle}>
                <div className="flex-1 grid grid-cols-7">
                  {TEST_BARS.map((color) => (
                    <div key={color} style={{ backgroundColor: color }} />
                  ))}
                </div>
                <div className="h-10 grid grid-cols-8 bg-[#0b0f17] items-center px-3 gap-2">
                  <div className="col-span-2 h-4 bg-white" />
                  <div className="col-span-2 h-4 bg-slate-400" />
                  <div className="col-span-2 h-4 bg-slate-700" />
                  <div className="col-span-2 h-4 bg-[#107C10]" />
                </div>
                <div className="h-9 bg-[#111827] flex items-center justify-between px-3 text-xs font-mono-tabular text-slate-100">
                  <span>XRETRODECK 240P</span>
                  <span>60 FPS</span>
                </div>
              </div>

              {activeShader.overlayClass && (
                <div
                  className={`${activeShader.overlayClass} absolute inset-0`}
                  style={{ opacity: Math.max(0, Math.min(1, prefs.shaderIntensity / 100)) }}
                />
              )}
            </div>
          </div>

          <p className="text-xs text-slate-400 font-mono-tabular">
            Scaling: {prefs.videoSmooth || prefs.shaderPreset === 'sharp_bilinear' ? 'Smooth' : 'Sharp'} ·
            Bright {prefs.brightness}% · Contrast {prefs.contrast}% · Audio {prefs.audioMuted ? 'Muted' : `${prefs.audioVolume}%`}
          </p>
        </section>

        {/* Right: Audio, Video & Shader Controls */}
        <div className="lg:col-span-7 space-y-6">
          {/* Audio Volume Card */}
          <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {prefs.audioMuted || prefs.audioVolume === 0 ? (
                  <VolumeX className="h-5 w-5 text-slate-400" />
                ) : (
                  <Volume2 className="h-5 w-5 text-emerald-400" />
                )}
                <h2 className="font-display text-lg font-semibold text-white">Master Audio</h2>
              </div>
              <button
                type="button"
                data-focusable="true"
                onClick={() => updatePref('audioMuted', !prefs.audioMuted)}
                className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  prefs.audioMuted
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                    : 'border-white/15 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                }`}
              >
                {prefs.audioMuted ? 'Unmute Audio' : 'Mute'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <label htmlFor="video-tab-volume">Output Volume</label>
                <span className="font-mono-tabular text-slate-200">
                  {prefs.audioMuted ? 'Muted' : `${prefs.audioVolume}%`}
                </span>
              </div>
              <input
                id="video-tab-volume"
                type="range"
                data-focusable="true"
                min={0}
                max={100}
                step={5}
                value={effectiveVol}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onPrefsChange({
                    ...prefs,
                    audioVolume: val,
                    audioMuted: val === 0 ? true : false,
                  });
                }}
                className="xrd-slider w-full"
              />
            </div>
          </section>

          {/* Display Scaling & Color Card */}
          <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-white">Display & Scaling</h2>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Aspect Ratio</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: '4:3', label: '4:3 Classic' },
                    { id: '16:9', label: '16:9 Full' },
                    { id: 'integer', label: 'Integer Fit' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-focusable="true"
                    onClick={() => updatePref('defaultAspectRatio', opt.id)}
                    className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                      prefs.defaultAspectRatio === opt.id
                        ? 'border-emerald-500 bg-[#107C10] text-white'
                        : 'border-white/10 bg-[#11151B] text-slate-300 hover:bg-[#1D232E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Pixel Filtering</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => updatePref('videoSmooth', false)}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                    !prefs.videoSmooth
                      ? 'border-emerald-500 bg-[#107C10] text-white'
                      : 'border-white/10 bg-[#11151B] text-slate-300 hover:bg-[#1D232E]'
                  }`}
                >
                  Sharp Pixels (Nearest)
                </button>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => updatePref('videoSmooth', true)}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                    prefs.videoSmooth
                      ? 'border-emerald-500 bg-[#107C10] text-white'
                      : 'border-white/10 bg-[#11151B] text-slate-300 hover:bg-[#1D232E]'
                  }`}
                >
                  Smooth (Bilinear)
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <label htmlFor="brightness-slider">Brightness</label>
                  <span className="font-mono-tabular text-slate-200">{prefs.brightness}%</span>
                </div>
                <input
                  id="brightness-slider"
                  type="range"
                  data-focusable="true"
                  min={50}
                  max={150}
                  step={5}
                  value={prefs.brightness}
                  onChange={(e) => updatePref('brightness', Number(e.target.value))}
                  className="xrd-slider w-full"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <label htmlFor="contrast-slider">Contrast</label>
                  <span className="font-mono-tabular text-slate-200">{prefs.contrast}%</span>
                </div>
                <input
                  id="contrast-slider"
                  type="range"
                  data-focusable="true"
                  min={50}
                  max={150}
                  step={5}
                  value={prefs.contrast}
                  onChange={(e) => updatePref('contrast', Number(e.target.value))}
                  className="xrd-slider w-full"
                />
              </div>
            </div>
          </section>

          {/* Shaders & Overlays Card */}
          <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-emerald-400" />
              <h2 className="font-display text-lg font-semibold text-white">Shaders & Overlays</h2>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {SHADER_PRESETS.map((preset) => {
                const active = prefs.shaderPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-focusable="true"
                    onClick={() => handleSelectShader(preset.id)}
                    className={`rounded-lg border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-emerald-500 bg-[#107C10]/20 text-white'
                        : 'border-white/10 bg-[#11151B] text-slate-200 hover:bg-[#1D232E]'
                    }`}
                  >
                    <div className="text-sm font-semibold">{preset.label}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{preset.description}</div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <label htmlFor="shader-intensity-slider">Overlay Intensity</label>
                <span className="font-mono-tabular text-slate-200">{prefs.shaderIntensity}%</span>
              </div>
              <input
                id="shader-intensity-slider"
                type="range"
                data-focusable="true"
                min={0}
                max={100}
                step={5}
                disabled={!activeShader.overlayClass}
                value={prefs.shaderIntensity}
                onChange={(e) => updatePref('shaderIntensity', Number(e.target.value))}
                className="xrd-slider w-full disabled:opacity-40"
              />
            </div>
          </section>

          {/* Per-System Shader & Aspect Overrides */}
          <PerSystemVideoCard prefs={prefs} onPrefsChange={onPrefsChange} />
        </div>
      </div>
    </div>
  );
}

function PerSystemVideoCard({
  prefs,
  onPrefsChange,
}: {
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences) => void;
}) {
  const systemList = Object.values(SYSTEMS);
  const overrides = prefs.perSystemVideo || {};

  const updateSystemOverride = (
    sysId: SystemId,
    patch: Partial<SystemVideoOverride> | null
  ) => {
    const nextMap = { ...overrides };
    if (!patch) {
      delete nextMap[sysId];
    } else {
      const merged: SystemVideoOverride = { ...(nextMap[sysId] || {}), ...patch };
      if (!merged.shaderPreset) delete merged.shaderPreset;
      if (!merged.aspectRatio) delete merged.aspectRatio;
      if (merged.videoSmooth === undefined) delete merged.videoSmooth;
      if (Object.keys(merged).length === 0) {
        delete nextMap[sysId];
      } else {
        nextMap[sysId] = merged;
      }
    }
    onPrefsChange({ ...prefs, perSystemVideo: nextMap });
  };

  return (
    <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Per-System Display Defaults
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Handhelds smart-default to LCD Grid + Integer Fit while consoles inherit your global
            display settings. Synced across Xbox and desktop.
          </p>
        </div>
        <button
          type="button"
          data-focusable="true"
          onClick={() =>
            onPrefsChange({
              ...prefs,
              perSystemVideo: JSON.parse(JSON.stringify(DEFAULT_PER_SYSTEM_VIDEO)),
            })
          }
          className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap self-start sm:self-auto"
        >
          Reset Smart Defaults
        </button>
      </div>

      <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#11151B]">
        {systemList.map((sys) => {
          const ov = overrides[sys.id];
          const hasOverride = Boolean(ov && (ov.shaderPreset || ov.aspectRatio));
          return (
            <div
              key={sys.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">
                  {sys.label}
                  {hasOverride && (
                    <span className="ml-2 text-emerald-400 font-mono-tabular">Custom</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  data-focusable="true"
                  aria-label={`${sys.shortLabel} shader preset`}
                  value={ov?.shaderPreset || ''}
                  onChange={(e) =>
                    updateSystemOverride(sys.id, {
                      shaderPreset: (e.target.value || undefined) as ShaderPreset | undefined,
                    })
                  }
                  className="rounded-md border border-white/15 bg-[#171C24] px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="">Shader: Global</option>
                  {SHADER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <select
                  data-focusable="true"
                  aria-label={`${sys.shortLabel} aspect ratio`}
                  value={ov?.aspectRatio || ''}
                  onChange={(e) =>
                    updateSystemOverride(sys.id, {
                      aspectRatio: (e.target.value || undefined) as
                        | '4:3'
                        | '16:9'
                        | 'integer'
                        | undefined,
                    })
                  }
                  className="rounded-md border border-white/15 bg-[#171C24] px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="">Aspect: Global</option>
                  <option value="4:3">4:3 Classic</option>
                  <option value="16:9">16:9 Full</option>
                  <option value="integer">Integer Fit</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

