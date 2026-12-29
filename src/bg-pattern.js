(() => {
  'use strict';

  const CORE = globalThis.BahaBgPatternCore;
  if (!CORE) return;

  let currentSettings = { ...CORE.DEFAULT_SETTINGS };
  let currentGallery = [];
  let activeImage = null;
  let rotateTimer = null;
  let xfadeToken = 0;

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

  function computeLayerVars(norm, img) {
    const cssUrl = `url("${img.dataUrl}")`;
    const overlays = getOverlayGradients(norm.overlay);
    const out = {
      image: cssUrl,
      overlayLight: overlays.light,
      overlayDark: overlays.dark,
      featherLayer: 'none',
      ar: '',
      size: 'cover',
      repeat: 'no-repeat',
      position: 'center center',
      fillColor: 'transparent',
      opacity: String(norm.bgOpacity / 100)
    };

    if (norm.fitMode === 'right-fill') {
      const ar = (img.width > 0 && img.height > 0) ? (img.width / img.height) : 1.7778;
      const fillRgb = img.leftEdgeColor || 'rgb(17, 17, 17)';
      const rgbInner = fillRgb.replace(/^rgb\(|\)$/g, '').trim();
      const arStr = ar.toFixed(4);
      const featherArStr = (ar * 0.3).toFixed(4);
      const imgW = `(100vh * ${arStr})`;
      const feather = `min(240px, 100vh * ${featherArStr})`;
      out.ar = arStr;
      out.featherLayer = `linear-gradient(to left, rgba(${rgbInner}, 0) 0, rgba(${rgbInner}, 0) calc(${imgW} - ${feather}), rgba(${rgbInner}, 0.30) calc(${imgW} - ${feather} * 0.58), rgba(${rgbInner}, 0.75) calc(${imgW} - ${feather} * 0.22), rgba(${rgbInner}, 1) calc(${imgW} + 2px), rgba(${rgbInner}, 1) 100%)`;
      out.size = 'auto 100%';
      out.repeat = 'no-repeat';
      out.position = 'right center';
      out.fillColor = fillRgb;
    } else if (norm.fitMode === 'contain-fill') {
      out.size = 'contain';
      out.repeat = 'no-repeat';
      out.position = 'center center';
      out.fillColor = img.edgeColor || img.leftEdgeColor || 'transparent';
    } else if (norm.fitMode === 'tile') {
      out.size = 'auto';
      out.repeat = 'repeat';
      out.position = '0 0';
      out.fillColor = 'transparent';
    }
    return out;
  }

  function removeXfadeLayers() {
    document.querySelectorAll('.bb-bg-xfade-layer').forEach((el) => el.remove());
  }

  function clearFromDocument() {
    xfadeToken++;
    removeXfadeLayers();
    activeImage = null;
    const html = document.documentElement;
    if (!html) return;
    html.removeAttribute('data-bb-bg-active');
    html.removeAttribute('data-bb-bg-glass');
    html.removeAttribute('data-bb-bg-fit');
    html.removeAttribute('data-bb-bg-motion');
    html.removeAttribute('data-bb-bg-id');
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

  function applyGlassVars(html, norm) {
    if (norm.cardOpacity < 100) {
      html.style.setProperty('--bb-card-alpha', (norm.cardOpacity / 100).toFixed(2));
      html.style.setProperty('--bb-card-blur', norm.cardBlur ? 'blur(10px) saturate(140%)' : 'none');
      html.setAttribute('data-bb-bg-glass', '1');
    } else {
      html.removeAttribute('data-bb-bg-glass');
      html.style.removeProperty('--bb-card-alpha');
      html.style.removeProperty('--bb-card-blur');
    }
  }

  function commitImageVars(html, norm, img, vars) {
    html.style.setProperty('--bb-bg-image', vars.image);
    html.style.setProperty('--bb-bg-overlay-light', vars.overlayLight);
    html.style.setProperty('--bb-bg-overlay-dark', vars.overlayDark);
    html.style.setProperty('--bb-bg-feather-layer', vars.featherLayer);
    if (vars.ar) html.style.setProperty('--bb-bg-ar', vars.ar);
    else html.style.removeProperty('--bb-bg-ar');
    html.style.setProperty('--bb-bg-size', vars.size);
    html.style.setProperty('--bb-bg-repeat', vars.repeat);
    html.style.setProperty('--bb-bg-position', vars.position);
    html.style.setProperty('--bb-bg-fill-color', vars.fillColor);
    html.style.setProperty('--bb-bg-opacity', vars.opacity);

    applyGlassVars(html, norm);
    if (norm.motionEffect) html.setAttribute('data-bb-bg-motion', '1');
    else html.removeAttribute('data-bb-bg-motion');
    html.setAttribute('data-bb-bg-fit', norm.fitMode);
    html.setAttribute('data-bb-bg-id', img.id);
    html.setAttribute('data-bb-bg-active', '1');
    activeImage = img;
    try {
      sessionStorage.setItem(CORE.LAST_PICK_SESSION_KEY, img.id);
    } catch (_) {}
  }

  function preloadImage(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).finally(resolve);
        } else {
          resolve();
        }
      };
      img.onerror = resolve;
      img.src = dataUrl;
    });
  }

  async function applyImage(norm, img, { crossfade = false } = {}) {
    const html = document.documentElement;
    if (!html) return;
    if (!norm.enabled || !img) {
      clearFromDocument();
      return;
    }

    const vars = computeLayerVars(norm, img);
    const shouldXfade = crossfade && document.body && activeImage && activeImage.id !== img.id;
    if (!shouldXfade) {
      xfadeToken++;
      removeXfadeLayers();
      commitImageVars(html, norm, img, vars);
      return;
    }

    const token = ++xfadeToken;
    await preloadImage(img.dataUrl);
    if (token !== xfadeToken || !document.body) return;

    removeXfadeLayers();
    const isDark = html.getAttribute('data-theme') === 'dark';
    const overlay = isDark ? vars.overlayDark : vars.overlayLight;
    const durationMs = norm.rotateIntervalSec <= 3 ? 350 : 600;
    const layer = document.createElement('div');
    layer.className = 'bb-bg-xfade-layer';
    layer.style.transitionDuration = `${durationMs}ms`;
    layer.style.backgroundColor = vars.fillColor;
    layer.style.backgroundImage = `${overlay}, ${vars.featherLayer}, ${vars.image}`;
    layer.style.backgroundSize = `100% 100%, 100% 100%, ${vars.size}`;
    layer.style.backgroundRepeat = `no-repeat, no-repeat, ${vars.repeat}`;
    layer.style.backgroundPosition = `0 0, 0 0, ${vars.position}`;
    document.body.appendChild(layer);

    // Force layout before transitioning opacity for smooth fade-in
    void layer.offsetWidth;
    layer.style.opacity = vars.opacity;

    setTimeout(() => {
      if (token !== xfadeToken) {
        layer.remove();
        return;
      }
      commitImageVars(html, norm, img, vars);
      layer.remove();
    }, durationMs + 40);
  }

  function resolveInitialImage(norm, gallery) {
    if (!gallery.length) return null;
    if (norm.rotateMode === 'per-load') {
      let lastId = '';
      try { lastId = sessionStorage.getItem(CORE.LAST_PICK_SESSION_KEY) || ''; } catch (_) {}
      return CORE.pickRandomImage(gallery, lastId);
    }
    if (norm.activeImageId) {
      const found = gallery.find((item) => item.id === norm.activeImageId);
      if (found) return found;
    }
    if (norm.rotateMode === 'interval' && norm.rotateShuffle) {
      let lastId = '';
      try { lastId = sessionStorage.getItem(CORE.LAST_PICK_SESSION_KEY) || ''; } catch (_) {}
      return CORE.pickRandomImage(gallery, lastId);
    }
    return gallery[0];
  }

  function stopRotationTimer() {
    if (rotateTimer) {
      clearInterval(rotateTimer);
      rotateTimer = null;
    }
  }

  function syncRotationTimer() {
    stopRotationTimer();
    if (!currentSettings.enabled) return;
    if (currentSettings.rotateMode !== 'interval') return;
    if (currentGallery.length < 2) return;

    const ms = Math.max(1, currentSettings.rotateIntervalSec) * 1000;
    rotateTimer = setInterval(() => {
      if (document.hidden || !currentSettings.enabled || currentGallery.length < 2) return;
      const nextImg = CORE.pickNextImage(currentGallery, activeImage?.id || '', currentSettings.rotateShuffle);
      if (nextImg) {
        void applyImage(currentSettings, nextImg, { crossfade: true });
      }
    }, ms);
  }

  function writeLocalCache(settings) {
    try {
      localStorage.setItem(CORE.LOCAL_CACHE_KEY, JSON.stringify(CORE.normalizeSettings(settings)));
    } catch (_) {}
  }

  function syncAndRender({ isInitial = false, crossfade = false } = {}) {
    if (!currentSettings.enabled || !currentGallery.length) {
      stopRotationTimer();
      clearFromDocument();
      return;
    }

    let target = null;
    if (isInitial) {
      target = resolveInitialImage(currentSettings, currentGallery);
    } else if (currentSettings.rotateMode === 'fixed') {
      target = currentGallery.find((i) => i.id === currentSettings.activeImageId) || currentGallery[0];
    } else if (activeImage && currentGallery.some((i) => i.id === activeImage.id)) {
      // If user explicitly clicked a different activeImageId in popup, honor it with crossfade
      if (currentSettings.activeImageId && currentSettings.activeImageId !== activeImage.id) {
        const chosen = currentGallery.find((i) => i.id === currentSettings.activeImageId);
        target = chosen || activeImage;
      } else {
        target = currentGallery.find((i) => i.id === activeImage.id) || currentGallery[0];
      }
    } else {
      target = resolveInitialImage(currentSettings, currentGallery);
    }

    void applyImage(currentSettings, target, { crossfade });
    syncRotationTimer();
  }

  function loadFromStorage() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.sync.get({ [CORE.SETTINGS_KEY]: CORE.DEFAULT_SETTINGS }, (syncRes) => {
      if (chrome.runtime?.lastError) return;
      currentSettings = CORE.normalizeSettings(syncRes?.[CORE.SETTINGS_KEY]);
      writeLocalCache(currentSettings);
      if (!currentSettings.enabled) {
        syncAndRender({ isInitial: true, crossfade: false });
        return;
      }
      chrome.storage.local.get([CORE.GALLERY_KEY, CORE.CUSTOM_IMAGE_KEY], (localRes) => {
        if (chrome.runtime?.lastError) return;
        currentGallery = CORE.normalizeGallery(localRes?.[CORE.GALLERY_KEY], localRes?.[CORE.CUSTOM_IMAGE_KEY]);
        syncAndRender({ isInitial: true, crossfade: false });
      });
    });
  }

  loadFromStorage();

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[CORE.SETTINGS_KEY]) {
        const prev = currentSettings;
        currentSettings = CORE.normalizeSettings(changes[CORE.SETTINGS_KEY].newValue);
        writeLocalCache(currentSettings);
        const imageChanged = prev.activeImageId !== currentSettings.activeImageId;
        if (currentSettings.enabled && !currentGallery.length) {
          chrome.storage.local.get([CORE.GALLERY_KEY, CORE.CUSTOM_IMAGE_KEY], (localRes) => {
            if (chrome.runtime?.lastError) return;
            currentGallery = CORE.normalizeGallery(localRes?.[CORE.GALLERY_KEY], localRes?.[CORE.CUSTOM_IMAGE_KEY]);
            syncAndRender({ isInitial: true, crossfade: false });
          });
        } else {
          syncAndRender({ isInitial: false, crossfade: imageChanged });
        }
      } else if (areaName === 'local' && (changes[CORE.GALLERY_KEY] || changes[CORE.CUSTOM_IMAGE_KEY])) {
        chrome.storage.local.get([CORE.GALLERY_KEY, CORE.CUSTOM_IMAGE_KEY], (localRes) => {
          if (chrome.runtime?.lastError) return;
          currentGallery = CORE.normalizeGallery(localRes?.[CORE.GALLERY_KEY], localRes?.[CORE.CUSTOM_IMAGE_KEY]);
          syncAndRender({ isInitial: false, crossfade: true });
        });
      }
    });
  }
})();
