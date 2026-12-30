(function (root) {
  'use strict';

  const SETTINGS_KEY = 'bb_ambient_effect_settings';
  const SETTINGS_CACHE_KEY = 'bb_ambient_settings_cache_v1';
  const PLAYBACK_STATE_KEY = 'bb_ambient_playback_state_v1';
  const PLAYBACK_HINT_KEY = 'bb_ambient_playback_hint_v1';
  const PLAYBACK_HINT_TTL_MS = 10 * 60 * 1000;

  const EFFECTS = Object.freeze([
    'snow',
    'maple',
    'rain',
    'sakura',
    'meteors'
  ]);
  const LAYERS = Object.freeze(['front', 'back']);
  const QUALITIES = Object.freeze(['standard', 'high']);

  const EFFECT_META = Object.freeze({
    snow: Object.freeze({
      id: 'snow',
      label: '飄雪',
      swatch: '#7dd3fc',
      backdropDark: 'linear-gradient(145deg, #0d1b2a 0%, #16283e 55%, #1d3550 100%)',
      backdropLight: 'linear-gradient(145deg, #dbeafe 0%, #e8f3ff 55%, #f0f9ff 100%)'
    }),
    maple: Object.freeze({
      id: 'maple',
      label: '楓葉',
      swatch: '#f97316',
      backdropDark: 'linear-gradient(145deg, #24130f 0%, #341b13 55%, #261614 100%)',
      backdropLight: 'linear-gradient(145deg, #ffedd5 0%, #fef3c7 55%, #fff7ed 100%)'
    }),
    rain: Object.freeze({
      id: 'rain',
      label: '細雨',
      swatch: '#60a5fa',
      backdropDark: 'linear-gradient(145deg, #0f172a 0%, #172438 55%, #1b2c40 100%)',
      backdropLight: 'linear-gradient(145deg, #dbe4ee 0%, #e5edf5 55%, #eef4f9 100%)'
    }),
    sakura: Object.freeze({
      id: 'sakura',
      label: '櫻花',
      swatch: '#f472b6',
      backdropDark: 'linear-gradient(145deg, #241322 0%, #311a2c 55%, #23162a 100%)',
      backdropLight: 'linear-gradient(145deg, #fce7f3 0%, #fdf2f8 55%, #fff1f5 100%)'
    }),
    meteors: Object.freeze({
      id: 'meteors',
      label: '流星',
      swatch: '#818cf8',
      backdropDark: 'linear-gradient(145deg, #090d1f 0%, #131b38 55%, #1a1f42 100%)',
      backdropLight: 'linear-gradient(145deg, #e0e7ff 0%, #e8eeff 55%, #eef2ff 100%)'
    })
  });

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    effect: 'snow',     // one of EFFECTS
    quality: 'high',    // 'standard' (lightweight / classic) | 'high' (detailed sprites, lighting, bokeh)
    layer: 'front',     // 'front' (z-index: 85) | 'back' (z-index: -1, above wallpaper / behind cards)
    density: 60,        // 20..100
    speed: 100,         // 50..200 (0.5x..2.0x)
    opacity: 75         // 20..100
  });

  function clampInt(val, min, max, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const enabled = Boolean(src.enabled);
    const effect = EFFECTS.includes(src.effect) ? src.effect : DEFAULT_SETTINGS.effect;
    const quality = QUALITIES.includes(src.quality) ? src.quality : DEFAULT_SETTINGS.quality;
    const layer = LAYERS.includes(src.layer) ? src.layer : DEFAULT_SETTINGS.layer;
    const density = clampInt(src.density, 20, 100, DEFAULT_SETTINGS.density);
    const speed = clampInt(src.speed, 50, 200, DEFAULT_SETTINGS.speed);
    const opacity = clampInt(src.opacity, 20, 100, DEFAULT_SETTINGS.opacity);
    return { enabled, effect, quality, layer, density, speed, opacity };
  }

  function formatSpeed(speed) {
    const val = clampInt(speed, 50, 200, DEFAULT_SETTINGS.speed);
    return `${(val / 100).toFixed(1)}x`;
  }

  function getEffectMeta(effect) {
    return EFFECT_META[effect] || EFFECT_META.snow;
  }

  root.BahaAmbientEffectCore = Object.freeze({
    SETTINGS_KEY,
    SETTINGS_CACHE_KEY,
    PLAYBACK_STATE_KEY,
    PLAYBACK_HINT_KEY,
    PLAYBACK_HINT_TTL_MS,
    EFFECTS,
    LAYERS,
    QUALITIES,
    EFFECT_META,
    DEFAULT_SETTINGS,
    normalizeSettings,
    formatSpeed,
    getEffectMeta
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
