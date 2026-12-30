(function (root) {
  'use strict';

  const SETTINGS_KEY = 'bb_ambient_effect_settings';
  const SETTINGS_CACHE_KEY = 'bb_ambient_settings_cache_v1';
  const PLAYBACK_STATE_KEY = 'bb_ambient_playback_state_v1';
  const PLAYBACK_HINT_KEY = 'bb_ambient_playback_hint_v1';
  const PLAYBACK_HINT_TTL_MS = 10 * 60 * 1000;

  const EFFECTS = Object.freeze(['snow', 'maple', 'rain']);
  const LAYERS = Object.freeze(['front', 'back']);

  const EFFECT_META = Object.freeze({
    snow: Object.freeze({ id: 'snow', label: '飄雪', emoji: '❄️' }),
    maple: Object.freeze({ id: 'maple', label: '楓葉', emoji: '🍁' }),
    rain: Object.freeze({ id: 'rain', label: '細雨', emoji: '🌧️' })
  });

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    effect: 'snow',  // 'snow' | 'maple' | 'rain'
    layer: 'front',  // 'front' (z-index: 85) | 'back' (z-index: -1, above wallpaper / behind cards)
    density: 60,     // 20..100
    speed: 100,      // 50..200 (0.5x..2.0x)
    opacity: 75      // 20..100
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
    const layer = LAYERS.includes(src.layer) ? src.layer : DEFAULT_SETTINGS.layer;
    const density = clampInt(src.density, 20, 100, DEFAULT_SETTINGS.density);
    const speed = clampInt(src.speed, 50, 200, DEFAULT_SETTINGS.speed);
    const opacity = clampInt(src.opacity, 20, 100, DEFAULT_SETTINGS.opacity);
    return { enabled, effect, layer, density, speed, opacity };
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
    EFFECT_META,
    DEFAULT_SETTINGS,
    normalizeSettings,
    formatSpeed,
    getEffectMeta
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
