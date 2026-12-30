(() => {
  'use strict';

  const CORE = globalThis.BahaBgPatternCore;
  if (!CORE) return;

  let currentSettings = { ...CORE.DEFAULT_SETTINGS };
  let currentGallery = [];
  let activeImage = null;
  let activeSlideEl = null;
  let activeShownAt = 0;
  let activeMotionOriginAt = 0;
  let rotateTimer = null;
  let xfadeToken = 0;
  let pendingRender = null;

  function parsePlaybackState(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const imageId = typeof parsed.imageId === 'string' ? parsed.imageId.trim() : '';
      const shownAt = Number(parsed.shownAt);
      const motionOriginAt = Number(parsed.motionOriginAt);
      if (!imageId || !Number.isFinite(shownAt) || shownAt <= 0) return null;
      return {
        imageId,
        shownAt,
        motionOriginAt: Number.isFinite(motionOriginAt) && motionOriginAt > 0 ? motionOriginAt : shownAt
      };
    } catch (_) {
      return null;
    }
  }

  function readPlaybackState() {
    try {
      const sess = parsePlaybackState(sessionStorage.getItem(CORE.PLAYBACK_STATE_KEY));
      if (sess) return sess;
    } catch (_) {}

    // New tab (e.g. middle-click / noopener): seed once from fresh localStorage hint, then run per-tab
    try {
      const hint = parsePlaybackState(localStorage.getItem(CORE.PLAYBACK_HINT_KEY));
      const now = Date.now();
      if (hint && now >= hint.shownAt && now - hint.shownAt <= CORE.PLAYBACK_HINT_TTL_MS) {
        try {
          sessionStorage.setItem(CORE.PLAYBACK_STATE_KEY, JSON.stringify(hint));
        } catch (_) {}
        return hint;
      }
    } catch (_) {}

    return null;
  }

  function writePlaybackState(imageId, shownAt, motionOriginAt) {
    if (!imageId) return;
    const payload = JSON.stringify({
      imageId,
      shownAt: Number.isFinite(shownAt) && shownAt > 0 ? shownAt : Date.now(),
      motionOriginAt: Number.isFinite(motionOriginAt) && motionOriginAt > 0 ? motionOriginAt : Date.now()
    });
    try {
      sessionStorage.setItem(CORE.PLAYBACK_STATE_KEY, payload);
      sessionStorage.setItem(CORE.LAST_PICK_SESSION_KEY, imageId);
    } catch (_) {}
    try {
      localStorage.setItem(CORE.PLAYBACK_HINT_KEY, payload);
    } catch (_) {}
  }

  function clearPlaybackState() {
    activeShownAt = 0;
    activeMotionOriginAt = 0;
    try {
      sessionStorage.removeItem(CORE.PLAYBACK_STATE_KEY);
    } catch (_) {}
  }

  function applyMotionPhase(slideEl, motionOriginAt, now = Date.now()) {
    if (!slideEl) return;
    const cycle = CORE.KEN_BURNS_CYCLE_MS || 28000;
    const elapsed = motionOriginAt > 0 ? Math.max(0, now - motionOriginAt) : 0;
    const phaseMs = elapsed % cycle;
    if (phaseMs > 0) {
      slideEl.style.animationDelay = `-${phaseMs}ms`;
    } else {
      slideEl.style.removeProperty('animation-delay');
    }
  }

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

  function ensureStage() {
    if (!document.body) return null;
    let stage = document.getElementById('bb-bg-stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'bb-bg-stage';
      stage.setAttribute('aria-hidden', 'true');
      document.body.prepend(stage);
    }
    return stage;
  }

  function applySlideStyles(slideEl, vars, isDark) {
    const overlay = isDark ? vars.overlayDark : vars.overlayLight;
    if (vars.fillColor && vars.fillColor !== 'transparent') {
      slideEl.style.backgroundColor = vars.fillColor;
    } else {
      slideEl.style.removeProperty('background-color');
    }
    slideEl.style.backgroundImage = `${overlay}, ${vars.featherLayer}, ${vars.image}`;
    slideEl.style.backgroundSize = `100% 100%, 100% 100%, ${vars.size}`;
    slideEl.style.backgroundRepeat = `no-repeat, no-repeat, ${vars.repeat}`;
    slideEl.style.backgroundPosition = `0 0, 0 0, ${vars.position}`;
  }

  function clearFromDocument() {
    xfadeToken++;
    pendingRender = null;
    activeImage = null;
    activeSlideEl = null;
    clearPlaybackState();
    document.getElementById('bb-bg-stage')?.remove();
    const html = document.documentElement;
    if (!html) return;
    html.removeAttribute('data-bb-bg-active');
    html.removeAttribute('data-bb-bg-glass');
    html.removeAttribute('data-bb-bg-fit');
    html.removeAttribute('data-bb-bg-motion');
    html.removeAttribute('data-bb-bg-id');
    for (const p of ['--bb-bg-opacity', '--bb-card-alpha', '--bb-card-blur']) {
      html.style.removeProperty(p);
    }
  }

  function applyRootMeta(html, norm, imgId) {
    html.style.setProperty('--bb-bg-opacity', String(norm.bgOpacity / 100));
    if (norm.cardOpacity < 100) {
      html.style.setProperty('--bb-card-alpha', (norm.cardOpacity / 100).toFixed(2));
      html.style.setProperty('--bb-card-blur', norm.cardBlur ? 'blur(10px) saturate(140%)' : 'none');
      html.setAttribute('data-bb-bg-glass', '1');
    } else {
      html.removeAttribute('data-bb-bg-glass');
      html.style.removeProperty('--bb-card-alpha');
      html.style.removeProperty('--bb-card-blur');
    }
    if (norm.motionEffect) html.setAttribute('data-bb-bg-motion', '1');
    else html.removeAttribute('data-bb-bg-motion');
    html.setAttribute('data-bb-bg-fit', norm.fitMode);
    html.setAttribute('data-bb-bg-id', imgId);
    html.setAttribute('data-bb-bg-active', '1');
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

  async function applyImage(norm, img, { crossfade = false, shownAt = 0, motionOriginAt = 0 } = {}) {
    const html = document.documentElement;
    if (!html) return;
    if (!norm.enabled || !img) {
      clearFromDocument();
      return;
    }

    const now = Date.now();
    const effShownAt = Number.isFinite(shownAt) && shownAt > 0 ? shownAt : now;
    const effMotionOriginAt = Number.isFinite(motionOriginAt) && motionOriginAt > 0 ? motionOriginAt : effShownAt;

    if (!document.body) {
      pendingRender = { norm, img, crossfade: false, shownAt: effShownAt, motionOriginAt: effMotionOriginAt };
      return;
    }

    const stage = ensureStage();
    if (!stage) return;

    const vars = computeLayerVars(norm, img);
    const isDark = html.getAttribute('data-theme') === 'dark';

    // Same image already displayed: update styling in-place with zero animation restart or twitch
    if (activeSlideEl && activeSlideEl.isConnected && activeImage && activeImage.id === img.id) {
      const wasMotion = html.getAttribute('data-bb-bg-motion') === '1';
      applyRootMeta(html, norm, img.id);
      applySlideStyles(activeSlideEl, vars, isDark);
      activeImage = img;
      if (!wasMotion && norm.motionEffect) {
        activeMotionOriginAt = now;
        activeSlideEl.style.removeProperty('animation-delay');
        writePlaybackState(img.id, activeShownAt || now, activeMotionOriginAt);
      }
      return;
    }

    const token = ++xfadeToken;
    const shouldXfade = Boolean(crossfade && activeSlideEl && activeSlideEl.isConnected);
    if (shouldXfade) {
      await preloadImage(img.dataUrl);
      if (token !== xfadeToken || !document.body) return;
    }

    const nextSlide = document.createElement('div');
    nextSlide.className = 'bb-bg-slide';
    nextSlide.dataset.bgId = img.id;
    applySlideStyles(nextSlide, vars, isDark);
    if (norm.motionEffect) {
      applyMotionPhase(nextSlide, effMotionOriginAt, Date.now());
    }

    const prevSlide = activeSlideEl;
    applyRootMeta(html, norm, img.id);

    if (!shouldXfade) {
      nextSlide.style.transition = 'none';
      nextSlide.classList.add('is-visible');
      stage.replaceChildren(nextSlide);
      // Restore transition for any subsequent opacity adjustments
      void nextSlide.offsetWidth;
      nextSlide.style.removeProperty('transition');
      activeSlideEl = nextSlide;
      activeImage = img;
      activeShownAt = effShownAt;
      activeMotionOriginAt = effMotionOriginAt;
    } else {
      const durationMs = norm.rotateIntervalSec <= 3 ? 350 : 600;
      nextSlide.style.transitionDuration = `${durationMs}ms`;
      stage.appendChild(nextSlide);
      activeSlideEl = nextSlide;
      activeImage = img;
      activeShownAt = effShownAt;
      activeMotionOriginAt = effMotionOriginAt;

      let cleaned = false;
      const cleanupPrev = () => {
        if (cleaned) return;
        cleaned = true;
        nextSlide.removeEventListener('transitionend', onTransitionEnd);
        clearTimeout(fallbackTimer);
        if (prevSlide && prevSlide !== activeSlideEl) {
          prevSlide.remove();
        }
        if (token === xfadeToken) {
          for (const child of Array.from(stage.children)) {
            if (child !== activeSlideEl) child.remove();
          }
        }
      };

      const onTransitionEnd = (e) => {
        if (e.target === nextSlide && e.propertyName === 'opacity') {
          cleanupPrev();
        }
      };

      nextSlide.addEventListener('transitionend', onTransitionEnd);
      const fallbackTimer = setTimeout(cleanupPrev, durationMs + 450);

      // Double rAF guarantees browser paints opacity: 0 before starting opacity: 0 -> 1 fade
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (token !== xfadeToken || !nextSlide.isConnected) {
            cleanupPrev();
            return;
          }
          nextSlide.classList.add('is-visible');
        });
      });
    }

    writePlaybackState(img.id, effShownAt, effMotionOriginAt);
  }

  // Mount deferred render as soon as <body> is parsed at document_start -> DOMContentLoaded
  if (!document.body) {
    const bodyObserver = new MutationObserver(() => {
      if (!document.body) return;
      bodyObserver.disconnect();
      if (pendingRender) {
        const job = pendingRender;
        pendingRender = null;
        void applyImage(job.norm, job.img, {
          crossfade: false,
          shownAt: job.shownAt,
          motionOriginAt: job.motionOriginAt
        });
      }
    });
    bodyObserver.observe(document.documentElement, { childList: true });
  }

  // Keep reading overlay synced if html[data-theme] toggles dynamically
  if (document.documentElement) {
    const themeObserver = new MutationObserver(() => {
      if (activeSlideEl && activeSlideEl.isConnected && activeImage && currentSettings.enabled) {
        const vars = computeLayerVars(currentSettings, activeImage);
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        applySlideStyles(activeSlideEl, vars, isDark);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  function resolveInitialPlayback(norm, gallery) {
    if (!gallery.length) return null;
    const now = Date.now();
    const saved = readPlaybackState();

    if (norm.rotateMode === 'per-load') {
      let lastId = saved?.imageId || '';
      if (!lastId) {
        try { lastId = sessionStorage.getItem(CORE.LAST_PICK_SESSION_KEY) || ''; } catch (_) {}
      }
      const img = CORE.pickRandomImage(gallery, lastId);
      return img ? { img, shownAt: now, motionOriginAt: now } : null;
    }

    if (norm.rotateMode === 'fixed') {
      const img = (norm.activeImageId && gallery.find((item) => item.id === norm.activeImageId)) || gallery[0];
      if (!img) return null;
      if (saved && saved.imageId === img.id) {
        return { img, shownAt: saved.shownAt, motionOriginAt: saved.motionOriginAt };
      }
      return { img, shownAt: now, motionOriginAt: now };
    }

    // Interval rotation mode: preserve current image, remaining countdown, and Ken Burns zoom phase across navigations
    const intervalMs = Math.max(1, norm.rotateIntervalSec) * 1000;
    if (saved) {
      const savedImg = gallery.find((item) => item.id === saved.imageId);
      if (savedImg) {
        const elapsed = now - saved.shownAt;
        if (elapsed >= 0 && elapsed < intervalMs) {
          return {
            img: savedImg,
            shownAt: saved.shownAt,
            motionOriginAt: saved.motionOriginAt
          };
        }
        // Interval already elapsed while navigating/away -> advance cleanly to next wallpaper
        const nextImg = CORE.pickNextImage(gallery, savedImg.id, norm.rotateShuffle);
        if (nextImg) {
          return { img: nextImg, shownAt: now, motionOriginAt: now };
        }
      }
    }

    if (norm.activeImageId) {
      const found = gallery.find((item) => item.id === norm.activeImageId);
      if (found) return { img: found, shownAt: now, motionOriginAt: now };
    }
    if (norm.rotateShuffle) {
      let lastId = '';
      try { lastId = sessionStorage.getItem(CORE.LAST_PICK_SESSION_KEY) || ''; } catch (_) {}
      const img = CORE.pickRandomImage(gallery, lastId);
      return img ? { img, shownAt: now, motionOriginAt: now } : null;
    }
    return { img: gallery[0], shownAt: now, motionOriginAt: now };
  }

  function stopRotationTimer() {
    if (rotateTimer) {
      clearTimeout(rotateTimer);
      rotateTimer = null;
    }
  }

  function syncRotationTimer() {
    stopRotationTimer();
    if (!currentSettings.enabled) return;
    if (currentSettings.rotateMode !== 'interval') return;
    if (currentGallery.length < 2) return;

    const intervalMs = Math.max(1, currentSettings.rotateIntervalSec) * 1000;
    const elapsed = activeShownAt > 0 ? Math.max(0, Date.now() - activeShownAt) : 0;
    const delayMs = Math.max(120, intervalMs - elapsed);

    rotateTimer = setTimeout(() => {
      rotateTimer = null;
      if (!currentSettings.enabled || currentSettings.rotateMode !== 'interval' || currentGallery.length < 2) {
        return;
      }
      if (document.hidden) return;
      const nextImg = CORE.pickNextImage(currentGallery, activeImage?.id || '', currentSettings.rotateShuffle);
      if (nextImg) {
        const now = Date.now();
        activeShownAt = now;
        activeMotionOriginAt = now;
        void applyImage(currentSettings, nextImg, {
          crossfade: true,
          shownAt: now,
          motionOriginAt: now
        });
      }
      syncRotationTimer();
    }, delayMs);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !rotateTimer) {
      syncRotationTimer();
    }
  });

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

    const now = Date.now();
    let plan = null;
    if (isInitial) {
      plan = resolveInitialPlayback(currentSettings, currentGallery);
    } else if (currentSettings.rotateMode === 'fixed') {
      const target = currentGallery.find((i) => i.id === currentSettings.activeImageId) || currentGallery[0];
      const keepTiming = Boolean(activeImage && target && activeImage.id === target.id);
      plan = target
        ? {
            img: target,
            shownAt: keepTiming ? activeShownAt : now,
            motionOriginAt: keepTiming ? activeMotionOriginAt : now
          }
        : null;
    } else if (activeImage && currentGallery.some((i) => i.id === activeImage.id)) {
      if (currentSettings.activeImageId && currentSettings.activeImageId !== activeImage.id && crossfade) {
        const chosen = currentGallery.find((i) => i.id === currentSettings.activeImageId);
        plan = chosen
          ? { img: chosen, shownAt: now, motionOriginAt: now }
          : { img: activeImage, shownAt: activeShownAt || now, motionOriginAt: activeMotionOriginAt || now };
      } else {
        const existing = currentGallery.find((i) => i.id === activeImage.id) || currentGallery[0];
        plan = existing
          ? { img: existing, shownAt: activeShownAt || now, motionOriginAt: activeMotionOriginAt || now }
          : null;
      }
    } else {
      plan = resolveInitialPlayback(currentSettings, currentGallery);
    }

    if (!plan?.img) {
      stopRotationTimer();
      clearFromDocument();
      return;
    }

    // Seed activeShownAt immediately (even if document.body isn't parsed yet) so syncRotationTimer computes exact remaining delay
    activeShownAt = plan.shownAt;
    activeMotionOriginAt = plan.motionOriginAt;
    void applyImage(currentSettings, plan.img, {
      crossfade,
      shownAt: plan.shownAt,
      motionOriginAt: plan.motionOriginAt
    });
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
