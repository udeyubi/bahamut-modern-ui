(() => {
  'use strict';

  const CORE = globalThis.BahaBgPatternCore;
  if (!CORE) return;

  let currentSettings = { ...CORE.DEFAULT_SETTINGS };
  let currentCustomImage = null;

  function getOverlayGradients(overlay) {
    if (overlay === 'left-fade') {
      return {
        light: 'linear-gradient(90deg, rgba(248, 248, 248, 0.76) 0%, rgba(248, 248, 248, 0.22) 100%)',
        dark: 'linear-gradient(90deg, rgba(0, 0, 0, 0.76) 0%, rgba(0, 0, 0, 0.20) 100%)'
      };
    }
    if (overlay === 'uniform') {
      return {
        light: 'linear-gradient(0deg, rgba(248, 248, 248, 0.45), rgba(248, 248, 248, 0.45))',
        dark: 'linear-gradient(0deg, rgba(0, 0, 0, 0.45), rgba(0, 0, 0, 0.45))'
      };
    }
    return { light: 'none', dark: 'none' };
  }

  function clearFromDocument() {
    const html = document.documentElement;
    if (!html) return;
    html.removeAttribute('data-bb-bg-active');
    html.removeAttribute('data-bb-bg-glass');
    html.removeAttribute('data-bb-bg-fit');
    const props = [
      '--bb-bg-image',
      '--bb-bg-overlay-light',
      '--bb-bg-overlay-dark',
      '--bb-bg-feather-layer',
      '--bb-bg-ar',
      '--bb-bg-size',
      '--bb-bg-repeat',
      '--bb-bg-position',
      '--bb-bg-fill-color',
      '--bb-bg-opacity',
      '--bb-card-alpha',
      '--bb-card-blur'
    ];
    for (const p of props) html.style.removeProperty(p);
  }

  function applyToDocument(settings, customImage) {
    const html = document.documentElement;
    if (!html) return;

    const norm = CORE.normalizeSettings(settings);
    const img = CORE.normalizeCustomImage(customImage);

    if (!norm.enabled || !img) {
      clearFromDocument();
      return;
    }

    const cssUrl = `url("${img.dataUrl}")`;
    const overlays = getOverlayGradients(norm.overlay);

    html.style.setProperty('--bb-bg-image', cssUrl);
    html.style.setProperty('--bb-bg-overlay-light', overlays.light);
    html.style.setProperty('--bb-bg-overlay-dark', overlays.dark);
    html.style.setProperty('--bb-bg-opacity', String(norm.bgOpacity / 100));

    if (norm.fitMode === 'right-fill') {
      const ar = (img.width > 0 && img.height > 0) ? (img.width / img.height) : 1.7778;
      const fillRgb = img.leftEdgeColor || 'rgb(17, 17, 17)';
      const rgbInner = fillRgb.replace(/^rgb\(|\)$/g, '').trim();
      const arStr = ar.toFixed(4);
      const featherArStr = (ar * 0.3).toFixed(4);
      const imgW = `(100vh * ${arStr})`;
      const feather = `min(240px, 100vh * ${featherArStr})`;
      const featherGrad = `linear-gradient(to left, rgba(${rgbInner}, 0) 0, rgba(${rgbInner}, 0) calc(${imgW} - ${feather}), rgba(${rgbInner}, 0.30) calc(${imgW} - ${feather} * 0.58), rgba(${rgbInner}, 0.75) calc(${imgW} - ${feather} * 0.22), rgba(${rgbInner}, 1) calc(${imgW} + 2px), rgba(${rgbInner}, 1) 100%)`;
      html.style.setProperty('--bb-bg-ar', arStr);
      html.style.setProperty('--bb-bg-feather-layer', featherGrad);
      html.style.setProperty('--bb-bg-size', 'auto 100%');
      html.style.setProperty('--bb-bg-repeat', 'no-repeat');
      html.style.setProperty('--bb-bg-position', 'right center');
      html.style.setProperty('--bb-bg-fill-color', fillRgb);
    } else if (norm.fitMode === 'contain-fill') {
      html.style.removeProperty('--bb-bg-ar');
      html.style.setProperty('--bb-bg-feather-layer', 'none');
      html.style.setProperty('--bb-bg-size', 'contain');
      html.style.setProperty('--bb-bg-repeat', 'no-repeat');
      html.style.setProperty('--bb-bg-position', 'center center');
      html.style.setProperty('--bb-bg-fill-color', img.edgeColor || img.leftEdgeColor || 'transparent');
    } else if (norm.fitMode === 'tile') {
      html.style.removeProperty('--bb-bg-ar');
      html.style.setProperty('--bb-bg-feather-layer', 'none');
      html.style.setProperty('--bb-bg-size', 'auto');
      html.style.setProperty('--bb-bg-repeat', 'repeat');
      html.style.setProperty('--bb-bg-position', '0 0');
      html.style.setProperty('--bb-bg-fill-color', 'transparent');
    } else {
      // 'cover' (default): full-viewport fixed, never repeats
      html.style.removeProperty('--bb-bg-ar');
      html.style.setProperty('--bb-bg-feather-layer', 'none');
      html.style.setProperty('--bb-bg-size', 'cover');
      html.style.setProperty('--bb-bg-repeat', 'no-repeat');
      html.style.setProperty('--bb-bg-position', 'center center');
      html.style.setProperty('--bb-bg-fill-color', 'transparent');
    }

    // Translucent glass cards when cardOpacity < 100%
    if (norm.cardOpacity < 100) {
      html.style.setProperty('--bb-card-alpha', (norm.cardOpacity / 100).toFixed(2));
      html.style.setProperty('--bb-card-blur', norm.cardBlur ? 'blur(10px) saturate(140%)' : 'none');
      html.setAttribute('data-bb-bg-glass', '1');
    } else {
      html.removeAttribute('data-bb-bg-glass');
      html.style.removeProperty('--bb-card-alpha');
      html.style.removeProperty('--bb-card-blur');
    }

    html.setAttribute('data-bb-bg-fit', norm.fitMode);
    html.setAttribute('data-bb-bg-active', '1');
  }

  function writeLocalCache(settings) {
    try {
      localStorage.setItem(CORE.LOCAL_CACHE_KEY, JSON.stringify(CORE.normalizeSettings(settings)));
    } catch (_) {}
  }

  // Load authoritative settings + custom image from chrome.storage
  function loadFromStorage() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.sync.get({ [CORE.SETTINGS_KEY]: CORE.DEFAULT_SETTINGS }, (syncRes) => {
      if (chrome.runtime?.lastError) return;
      currentSettings = CORE.normalizeSettings(syncRes?.[CORE.SETTINGS_KEY]);
      writeLocalCache(currentSettings);
      if (currentSettings.enabled) {
        chrome.storage.local.get(CORE.CUSTOM_IMAGE_KEY, (localRes) => {
          if (chrome.runtime?.lastError) return;
          currentCustomImage = CORE.normalizeCustomImage(localRes?.[CORE.CUSTOM_IMAGE_KEY]);
          applyToDocument(currentSettings, currentCustomImage);
        });
      } else {
        applyToDocument(currentSettings, currentCustomImage);
      }
    });
  }

  loadFromStorage();

  // Instant live updates across all open B.php / C.php / Co.php tabs
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[CORE.SETTINGS_KEY]) {
        currentSettings = CORE.normalizeSettings(changes[CORE.SETTINGS_KEY].newValue);
        writeLocalCache(currentSettings);
        if (currentSettings.enabled && !currentCustomImage) {
          chrome.storage.local.get(CORE.CUSTOM_IMAGE_KEY, (localRes) => {
            if (chrome.runtime?.lastError) return;
            currentCustomImage = CORE.normalizeCustomImage(localRes?.[CORE.CUSTOM_IMAGE_KEY]);
            applyToDocument(currentSettings, currentCustomImage);
          });
        } else {
          applyToDocument(currentSettings, currentCustomImage);
        }
      } else if (areaName === 'local' && changes[CORE.CUSTOM_IMAGE_KEY]) {
        currentCustomImage = CORE.normalizeCustomImage(changes[CORE.CUSTOM_IMAGE_KEY].newValue);
        applyToDocument(currentSettings, currentCustomImage);
      }
    });
  }
})();
